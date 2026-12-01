use std::{env, fs};

/// Spike only: the page reports its check results here. They are written to `$SPIKE_OUT` and the app exits,
/// so the whole run needs no human at the keyboard.
#[tauri::command]
fn report(app: tauri::AppHandle, json: String) {
    if let Ok(path) = env::var("SPIKE_OUT") {
        let _ = fs::write(path, json);
    }
    app.exit(0);
}

/// Spike only: progress breadcrumbs, appended to `$SPIKE_OUT.log`, so a hang can be located.
#[tauri::command]
fn trace(msg: String) {
    if let Ok(path) = env::var("SPIKE_OUT") {
        use std::io::Write;
        if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(format!("{path}.log")) {
            let _ = writeln!(f, "{msg}");
        }
    }
}

/// Shows a native "Save as…" dialog and writes `content` to the chosen file.
/// Returns the path, or `None` if the user cancelled. The page supplies only a suggested name and the text:
/// it can never pick the destination, so a compromised page cannot write arbitrary files.
#[tauri::command]
async fn save_text_file(app: tauri::AppHandle, default_name: String, content: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let name = safe_file_name(&default_name);
    let mut dialog = app.dialog().file().set_file_name(&name);
    if let Some(ext) = std::path::Path::new(&name).extension().and_then(|e| e.to_str()) {
        dialog = dialog.add_filter(ext.to_uppercase(), &[ext]);
    }
    let Some(picked) = dialog.blocking_save_file() else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, content).map_err(|e| format!("Could not write {}: {e}", path.display()))?;
    Ok(Some(path.display().to_string()))
}

/// A suggested file name without path separators or control characters.
fn safe_file_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| if c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') { '_' } else { c })
        .collect();
    let trimmed = cleaned.trim_matches(|c: char| c == '.' || c.is_whitespace());
    if trimmed.is_empty() { "download.txt".to_string() } else { trimmed.chars().take(120).collect() }
}

#[cfg(test)]
mod tests {
    use super::safe_file_name;

    #[test]
    fn file_names_cannot_escape_or_be_empty() {
        assert_eq!(safe_file_name("../../etc/passwd"), "_.._etc_passwd");
        assert_eq!(safe_file_name("a:b*c?.json"), "a_b_c_.json");
        assert_eq!(safe_file_name("   "), "download.txt");
        assert_eq!(safe_file_name("..."), "download.txt");
        assert_eq!(safe_file_name("Shop API.openapi.yaml"), "Shop API.openapi.yaml");
        assert_eq!(safe_file_name(&"x".repeat(300)).len(), 120);
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_websocket::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![report, trace, save_text_file])
        .run(tauri::generate_context!())
        .expect("error while running Inspectman");
}
