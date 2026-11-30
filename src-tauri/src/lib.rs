use std::fs;
use std::path::{Path, PathBuf};
use tauri::Manager;

/// A dataset folder as the frontend receives it. v1 folders (papers/ and graph.json only) load as before; v2.0.0
/// folders add the instrument files, the vocabularies, the repairs, the places and the datapackage. Optional parts
/// that are missing are `None`; files that cannot be read are reported in `warnings`, never fatal unless no record
/// loads at all.
#[derive(serde::Serialize, Debug)]
struct Dataset {
    path: String,
    bundled: bool,
    version: String,
    papers: Vec<serde_json::Value>,
    instruments: Vec<serde_json::Value>,
    graph: Option<serde_json::Value>,
    graph_v1: Option<serde_json::Value>,
    families: Option<serde_json::Value>,
    codebook: Option<serde_json::Value>,
    repairs: Option<serde_json::Value>,
    places: Option<serde_json::Value>,
    datapackage: Option<serde_json::Value>,
    /// verbatim passages, present only in a private local folder (evidence-quotes.json), never bundled
    quotes: Option<serde_json::Value>,
    warnings: Vec<String>,
}

/// Accepts the repo root, its `data/` dir, or the `papers/` dir itself.
fn resolve_papers_dir(dir: &Path) -> Option<PathBuf> {
    for candidate in [dir.join("papers"), dir.join("data").join("papers"), dir.to_path_buf()] {
        if candidate.is_dir()
            && fs::read_dir(&candidate).map_or(false, |mut d| {
                d.any(|e| e.map_or(false, |e| e.path().extension().map_or(false, |x| x == "json")))
            })
        {
            if candidate == dir && !dir.ends_with("papers") {
                continue;
            }
            return Some(candidate);
        }
    }
    None
}

fn json_files(dir: &Path) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = fs::read_dir(dir)
        .map(|rd| {
            rd.filter_map(|e| e.ok())
                .map(|e| e.path())
                .filter(|p| p.is_file() && p.extension().map_or(false, |x| x == "json"))
                .collect()
        })
        .unwrap_or_default();
    v.sort();
    v
}

fn read_json(path: &Path, warnings: &mut Vec<String>) -> Option<serde_json::Value> {
    if !path.is_file() {
        return None;
    }
    match fs::read_to_string(path).map_err(|e| e.to_string()).and_then(|t| serde_json::from_str(&t).map_err(|e| e.to_string())) {
        Ok(v) => Some(v),
        Err(e) => {
            warnings.push(format!("{}: {e}", path.display()));
            None
        }
    }
}

/// Every JSON file of a folder that parses and carries `key`; the others are reported.
fn read_objects(dir: &Path, key: &str, warnings: &mut Vec<String>) -> Vec<serde_json::Value> {
    let mut out = Vec::new();
    for p in json_files(dir) {
        if let Some(v) = read_json(&p, warnings) {
            if v.get(key).is_some() {
                out.push(v);
            } else {
                warnings.push(format!("{}: no `{key}`, skipped", p.display()));
            }
        }
    }
    out
}

fn read_dataset(dir: &Path, bundled: bool) -> Result<Dataset, String> {
    let papers_dir = resolve_papers_dir(dir).ok_or_else(|| {
        format!(
            "No papers/*.json found under {} — pick the repo checkout, its data/ folder, or the papers/ folder.",
            dir.display()
        )
    })?;
    let data = papers_dir.parent().unwrap_or(&papers_dir).to_path_buf();
    let mut warnings = Vec::new();
    let papers = read_objects(&papers_dir, "id", &mut warnings);
    if papers.is_empty() {
        return Err(format!("{} contains no readable records ({} problems: {})", papers_dir.display(), warnings.len(), warnings.join("; ")));
    }
    let instruments = read_objects(&data.join("instruments"), "instrument_key", &mut warnings);
    let datapackage = read_json(&data.join("datapackage.json"), &mut warnings);
    let version = datapackage
        .as_ref()
        .and_then(|d| d.get("version"))
        .and_then(|v| v.as_str())
        .unwrap_or("1.0.0")
        .to_string();
    // the private passages may sit in the folder itself or next to the package (work/v2/out/private/)
    let quotes = read_json(&data.join("evidence-quotes.json"), &mut warnings)
        .or_else(|| data.parent().and_then(|p| p.parent()).and_then(|p| read_json(&p.join("private").join("evidence-quotes.json"), &mut warnings)));
    Ok(Dataset {
        path: data.display().to_string(),
        bundled,
        version,
        papers,
        instruments,
        graph: read_json(&data.join("graph.json"), &mut warnings),
        graph_v1: read_json(&data.join("graph_v1.json"), &mut warnings),
        families: read_json(&data.join("vocab").join("families.json"), &mut warnings),
        codebook: read_json(&data.join("vocab").join("codebook.json"), &mut warnings),
        repairs: read_json(&data.join("repairs.json"), &mut warnings),
        places: read_json(&data.join("places.json"), &mut warnings),
        datapackage,
        quotes,
        warnings,
    })
}

#[tauri::command]
fn load_dataset(app: tauri::AppHandle, path: Option<String>) -> Result<Dataset, String> {
    match path {
        Some(p) => read_dataset(Path::new(&p), false),
        None => {
            let resource = app
                .path()
                .resolve("resources/data", tauri::path::BaseDirectory::Resource)
                .map_err(|e| format!("Bundled dataset not found: {e}"))?;
            read_dataset(&resource, true)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bundled() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/data")
    }
    fn v1() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/v1")
    }
    fn declared(ds: &Dataset, key: &str) -> usize {
        ds.datapackage.as_ref().unwrap()["counts"][key].as_u64().unwrap() as usize
    }

    #[test]
    fn bundled_v2_matches_its_declared_counts() {
        let ds = read_dataset(&bundled(), true).expect("bundled v2 should load");
        assert_eq!(ds.version, "2.0.0");
        assert_eq!(ds.papers.len(), declared(&ds, "records"));
        assert_eq!(ds.instruments.len(), declared(&ds, "instruments"));
        assert_eq!(ds.graph.as_ref().unwrap()["links"].as_array().unwrap().len(), declared(&ds, "graph_links"));
        assert!(ds.families.is_some() && ds.codebook.is_some() && ds.repairs.is_some() && ds.places.is_some());
        assert!(ds.quotes.is_none(), "the bundled copy must never carry the private passages");
        assert!(ds.warnings.is_empty(), "warnings: {:?}", ds.warnings);
    }

    #[test]
    fn v1_folder_still_loads() {
        let ds = read_dataset(&v1(), false).expect("v1 should load");
        assert_eq!(ds.version, "1.0.0");
        assert!(!ds.papers.is_empty());
        assert!(ds.instruments.is_empty() && ds.families.is_none() && ds.datapackage.is_some());
        assert!(ds.graph.is_some());
    }

    #[test]
    fn papers_dir_and_root_shapes_load() {
        let a = read_dataset(&bundled().join("papers"), false).unwrap();
        let b = read_dataset(bundled().parent().unwrap(), false).unwrap();
        assert_eq!(a.papers.len(), b.papers.len());
    }

    #[test]
    fn stale_path_errors_cleanly() {
        let err = read_dataset(Path::new("/nonexistent/emissary-test"), false).unwrap_err();
        assert!(err.contains("No papers"), "got: {err}");
    }

    #[test]
    fn a_bad_file_is_reported_not_fatal() {
        let tmp = std::env::temp_dir().join(format!("emissary-test-{}", std::process::id()));
        let papers = tmp.join("papers");
        fs::create_dir_all(&papers).unwrap();
        fs::write(papers.join("a.json"), r#"{"id":"a","bibliographic":{"title":"t","year":2000},"instrument":{}}"#).unwrap();
        fs::write(papers.join("b.json"), "{ not json").unwrap();
        fs::write(papers.join("schema.json"), r#"{"$schema":"x"}"#).unwrap();
        let ds = read_dataset(&tmp, false).unwrap();
        assert_eq!(ds.papers.len(), 1);
        assert_eq!(ds.warnings.len(), 2, "{:?}", ds.warnings);
        fs::remove_dir_all(&tmp).ok();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![load_dataset])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
