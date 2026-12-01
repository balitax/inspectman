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

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_websocket::init())
        .invoke_handler(tauri::generate_handler![report, trace])
        .run(tauri::generate_context!())
        .expect("error while running Inspectman");
}
