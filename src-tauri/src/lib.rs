use std::io::{ErrorKind, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use std::{env, fs};
use tauri::{ipc::Channel, State};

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

// ---- OAuth sign-in through a loopback redirect (RFC 8252) -------------------------------------------------------------

const SIGNED_IN_PAGE: &str = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Signed in</title><meta name=\"referrer\" content=\"no-referrer\"></head><body style=\"font:16px system-ui;margin:15vh auto;max-width:28rem;text-align:center\"><h1 style=\"font-size:1.25rem\">Signed in</h1><p>You can close this tab and return to Inspectman.</p></body></html>";

#[derive(Default)]
struct OAuthState {
    /// Cancel flag of the sign-in currently waiting, so a retry (or Cancel) frees the port at once.
    cancel: Mutex<Option<Arc<AtomicBool>>>,
}

/// Answers one connection. Returns the request target (`/callback?code=…&state=…`) if it was the redirect.
fn answer(mut stream: TcpStream) -> Option<String> {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let mut buf = [0u8; 8192];
    let n = stream.read(&mut buf).ok()?;
    let head = String::from_utf8_lossy(&buf[..n]);
    let line = head.lines().next()?;
    let mut parts = line.split_whitespace();
    let (method, target) = (parts.next()?, parts.next()?);
    let is_callback = method == "GET" && (target == "/callback" || target.starts_with("/callback?"));
    let (status, body) = if is_callback { ("200 OK", SIGNED_IN_PAGE) } else { ("404 Not Found", "Not found") };
    let reply = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(reply.as_bytes());
    let _ = stream.flush();
    if is_callback { Some(target.to_string()) } else { None }
}

fn bind_loopback(port: u16) -> Result<TcpListener, String> {
    // A previous attempt may still be shutting down; give it a moment to release the port.
    let mut last = None;
    for _ in 0..30 {
        match TcpListener::bind(("127.0.0.1", port)) {
            Ok(l) => return Ok(l),
            Err(e) => { last = Some(e); std::thread::sleep(Duration::from_millis(100)); }
        }
    }
    Err(format!(
        "Port {port} is already in use ({}). Close whatever is using it, or finish the earlier sign-in, and try again.",
        last.map(|e| e.to_string()).unwrap_or_default()
    ))
}

/// Waits for the provider to redirect the browser to `http://127.0.0.1:<port>/callback`, and returns the request target.
/// Listens on the loopback interface only; anything other than `GET /callback` gets a 404 and is ignored.
fn wait_for_callback(port: u16, timeout: Duration, cancel: &AtomicBool, on_ready: impl Fn(u16)) -> Result<String, String> {
    let listener = bind_loopback(port)?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    on_ready(listener.local_addr().map_err(|e| e.to_string())?.port());
    let deadline = Instant::now() + timeout;
    loop {
        if cancel.load(Ordering::SeqCst) { return Err("Sign-in was cancelled.".into()); }
        if Instant::now() >= deadline { return Err("Timed out waiting for the sign-in to finish.".into()); }
        match listener.accept() {
            Ok((stream, _)) => { if let Some(target) = answer(stream) { return Ok(target); } }
            Err(e) if e.kind() == ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(40)),
            Err(e) => return Err(e.to_string()),
        }
    }
}

/// Starts listening, tells the page when it is ready (so the page can open the browser), then returns the redirect target.
#[tauri::command]
async fn oauth_loopback(state: State<'_, OAuthState>, port: u16, timeout_secs: u64, on_ready: Channel<u16>) -> Result<String, String> {
    let flag = Arc::new(AtomicBool::new(false));
    if let Some(old) = state.cancel.lock().unwrap().replace(flag.clone()) { old.store(true, Ordering::SeqCst); }
    tauri::async_runtime::spawn_blocking(move || {
        wait_for_callback(port, Duration::from_secs(timeout_secs.clamp(10, 900)), &flag, |p| { let _ = on_ready.send(p); })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn oauth_loopback_cancel(state: State<'_, OAuthState>) {
    if let Some(flag) = state.cancel.lock().unwrap().take() { flag.store(true, Ordering::SeqCst); }
}

/// The message of an error and of everything beneath it ("error sending request: client error (Connect): dns error: …").
fn error_chain(e: &dyn std::error::Error) -> String {
    let mut parts: Vec<String> = vec![e.to_string()];
    let mut cur = e.source();
    while let Some(c) = cur {
        let m = c.to_string();
        if parts.last() != Some(&m) { parts.push(m); }
        cur = c.source();
    }
    parts.join(": ")
}

/// The HTTP plugin reports every connection failure as "error sending request for url" and drops the cause.
/// After a failed request the app asks this command what is actually wrong (DNS, refused, TLS, timeout).
/// It sends one HEAD request without redirects; `None` means the server answered, so the earlier failure was something else.
#[tauri::command]
async fn diagnose_connection(url: String) -> Option<String> {
    use tauri_plugin_http::reqwest;
    let parsed = reqwest::Url::parse(&url).ok()?;
    if !matches!(parsed.scheme(), "http" | "https") { return None; }
    let client = reqwest::Client::builder().timeout(Duration::from_secs(8)).redirect(reqwest::redirect::Policy::none()).build().ok()?;
    match client.head(parsed).send().await {
        Ok(_) => None,
        Err(e) if e.is_timeout() => Some("The connection timed out.".to_string()),
        Err(e) => Some(error_chain(&e)),
    }
}

/// Collection files returned by `git_import` (repository-relative path → text).
#[derive(serde::Serialize)]
struct GitImport {
    head: String,
    branch: String,
    files: std::collections::HashMap<String, String>,
}

fn is_import_file(path: &std::path::Path) -> bool {
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else { return false };
    name == "inspectman.collection.json" || name.ends_with(".request.json") || name.ends_with(".env.json")
}

/// Accepts HTTPS and SSH Git URLs only. Arguments are passed to `git` directly (never through a shell), and a
/// leading `-` or any control/whitespace character is rejected so the URL can never become a git option.
fn validate_git_url(url: &str) -> Result<(), String> {
    let u = url.trim();
    if u.is_empty() { return Err("Enter a Git URL first.".into()); }
    if u.starts_with('-') || u.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("That Git URL is not valid. Spaces and control characters are not allowed.".into());
    }
    let https = u.starts_with("https://") || u.starts_with("http://");
    let ssh = u.starts_with("ssh://") || u.starts_with("git+ssh://");
    let scp = !u.contains("://") && u.contains(':');
    if !(https || ssh || scp) {
        return Err("Use an HTTPS or SSH Git URL (for example https://github.com/owner/repo.git or git@github.com:owner/repo.git).".into());
    }
    Ok(())
}

fn collect_import_files(
    root: &std::path::Path,
    dir: &std::path::Path,
    out: &mut std::collections::HashMap<String, String>,
    count: &mut usize,
) -> Result<(), String> {
    for entry in std::fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        let file_type = entry.file_type().map_err(|e| e.to_string())?;
        if file_type.is_symlink() { continue; }
        if file_type.is_dir() {
            if path.file_name().and_then(|n| n.to_str()) == Some(".git") { continue; }
            collect_import_files(root, &path, out, count)?;
        } else if file_type.is_file() && is_import_file(&path) {
            *count += 1;
            if *count > 5_000 { return Err("The repository has too many collection files (limit 5000).".into()); }
            let len = std::fs::metadata(&path).map_err(|e| e.to_string())?.len();
            if len > 20 * 1024 * 1024 { return Err(format!("{} is too large (limit 20 MB).", path.display())); }
            let text = std::fs::read_to_string(&path).map_err(|e| format!("Could not read {}: {e}", path.display()))?;
            let rel = path.strip_prefix(root).map_err(|e| e.to_string())?.to_string_lossy().replace('\\', "/");
            out.insert(rel, text);
        }
    }
    Ok(())
}

/// Desktop only: clones a Git URL (HTTPS or SSH) with the system `git` and returns its collection files.
/// SSH uses the user's agent/keys; set `GIT_TERMINAL_PROMPT=0` so a missing credential fails instead of hanging.
#[tauri::command]
async fn git_import(url: String, branch: Option<String>) -> Result<GitImport, String> {
    tauri::async_runtime::spawn_blocking(move || git_import_blocking(url, branch))
        .await
        .map_err(|e| e.to_string())?
}

fn git_import_blocking(url: String, branch: Option<String>) -> Result<GitImport, String> {
    validate_git_url(&url)?;
    let dir = std::env::temp_dir().join(format!(
        "inspectman-git-{}-{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0),
    ));
    let result = (|| -> Result<GitImport, String> {
        let mut cmd = std::process::Command::new("git");
        cmd.arg("clone").arg("--depth").arg("1");
        if let Some(b) = branch.as_deref().map(str::trim).filter(|b| !b.is_empty()) {
            if b.starts_with('-') || b.chars().any(|c| c.is_control() || c.is_whitespace()) {
                return Err("Invalid branch name.".into());
            }
            cmd.arg("--branch").arg(b);
        }
        cmd.arg("--").arg(&url).arg(&dir);
        cmd.env("GIT_TERMINAL_PROMPT", "0");
        if url.starts_with("ssh://") || url.starts_with("git+ssh://") || (!url.contains("://") && url.contains(':')) {
            cmd.env("GIT_SSH_COMMAND", "ssh -o BatchMode=yes -o ConnectTimeout=20");
        }
        let out = cmd.output().map_err(|e| format!("Could not run git: {e}. Install Git and make sure it is on PATH."))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() { "git clone failed.".into() } else { err });
        }
        let head_out = std::process::Command::new("git").arg("-C").arg(&dir).arg("rev-parse").arg("HEAD").output().map_err(|e| e.to_string())?;
        if !head_out.status.success() { return Err("Could not read the cloned repository.".into()); }
        let head = String::from_utf8_lossy(&head_out.stdout).trim().to_string();
        let branch_out = std::process::Command::new("git").arg("-C").arg(&dir).arg("rev-parse").arg("--abbrev-ref").arg("HEAD").output().map_err(|e| e.to_string())?;
        let branch = String::from_utf8_lossy(&branch_out.stdout).trim().to_string();
        let mut files = std::collections::HashMap::new();
        collect_import_files(&dir, &dir, &mut files, &mut 0)?;
        Ok(GitImport { head, branch, files })
    })();
    let _ = std::fs::remove_dir_all(&dir);
    result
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
    use super::{collect_import_files, diagnose_connection, error_chain, is_import_file, safe_file_name, validate_git_url, wait_for_callback};
    use std::io::{Read, Write};
    use std::net::TcpStream;
    use std::sync::atomic::AtomicBool;
    use std::sync::{mpsc, Arc};
    use std::time::Duration;

    fn request(port: u16, target: &str) -> String {
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        write!(s, "GET {target} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n").unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        out
    }

    #[test]
    fn callback_returns_the_redirect_target_and_ignores_other_requests() {
        let (tx, rx) = mpsc::channel();
        let handle = std::thread::spawn(move || {
            let cancel = AtomicBool::new(false);
            wait_for_callback(0, Duration::from_secs(10), &cancel, move |p| { tx.send(p).unwrap(); })
        });
        let port = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(request(port, "/favicon.ico").starts_with("HTTP/1.1 404"));
        assert!(request(port, "/callbackx?code=evil").starts_with("HTTP/1.1 404"));
        let ok = request(port, "/callback?code=abc&state=xyz");
        assert!(ok.starts_with("HTTP/1.1 200") && ok.contains("Signed in"));
        assert!(!ok.contains("abc"), "the page must not echo the code");
        assert_eq!(handle.join().unwrap(), Ok("/callback?code=abc&state=xyz".to_string()));
    }

    #[test]
    fn times_out_and_can_be_cancelled() {
        let cancel = AtomicBool::new(false);
        assert_eq!(wait_for_callback(0, Duration::from_millis(150), &cancel, |_| {}), Err("Timed out waiting for the sign-in to finish.".to_string()));
        let cancelled = Arc::new(AtomicBool::new(false));
        let flag = cancelled.clone();
        let handle = std::thread::spawn(move || wait_for_callback(0, Duration::from_secs(30), &flag, |_| {}));
        std::thread::sleep(Duration::from_millis(100));
        cancelled.store(true, std::sync::atomic::Ordering::SeqCst);
        assert_eq!(handle.join().unwrap(), Err("Sign-in was cancelled.".to_string()));
    }

    #[test]
    fn explains_why_a_connection_failed() {
        // nothing listens on port 1: the cause must be in the message, not just "error sending request"
        let why = tauri::async_runtime::block_on(diagnose_connection("http://127.0.0.1:1/".into())).expect("a failure is reported");
        assert!(why.to_lowercase().contains("refused") || why.contains("os error"), "got: {why}");
        assert!(tauri::async_runtime::block_on(diagnose_connection("ftp://example.com/".into())).is_none());
        assert!(tauri::async_runtime::block_on(diagnose_connection("not a url".into())).is_none());
        let io = std::io::Error::new(std::io::ErrorKind::Other, "boom");
        assert_eq!(error_chain(&io), "boom");
    }

    #[test]
    fn git_urls_are_validated_before_reaching_git() {
        assert!(validate_git_url("https://github.com/owner/repo.git").is_ok());
        assert!(validate_git_url("ssh://git@gitlab.example.com/group/repo.git").is_ok());
        assert!(validate_git_url("git@github.com:owner/repo.git").is_ok());
        assert!(validate_git_url("--upload-pack=evil").is_err());
        assert!(validate_git_url("https://example.com/a b").is_err());
        assert!(validate_git_url("ftp://example.com/repo.git").is_err());
        assert!(validate_git_url("").is_err());
    }

    #[test]
    fn only_collection_files_are_imported() {
        let root = std::env::temp_dir().join(format!("inspectman-import-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("api/shop")).unwrap();
        std::fs::create_dir_all(root.join("api/environments")).unwrap();
        std::fs::write(root.join("api/shop/inspectman.collection.json"), "{}").unwrap();
        std::fs::write(root.join("api/shop/get.request.json"), "{}").unwrap();
        std::fs::write(root.join("api/shop/package.json"), "{}").unwrap();
        std::fs::write(root.join("api/environments/dev.env.json"), "{}").unwrap();
        let mut files = std::collections::HashMap::new();
        collect_import_files(&root, &root, &mut files, &mut 0).unwrap();
        assert_eq!(files.len(), 3);
        assert!(files.contains_key("api/shop/inspectman.collection.json"));
        assert!(files.contains_key("api/shop/get.request.json"));
        assert!(files.contains_key("api/environments/dev.env.json"));
        assert!(!is_import_file(std::path::Path::new("api/shop/package.json")));
        let _ = std::fs::remove_dir_all(&root);
    }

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
        .manage(OAuthState::default())
        .invoke_handler(tauri::generate_handler![report, trace, save_text_file, oauth_loopback, oauth_loopback_cancel, diagnose_connection, git_import])
        .run(tauri::generate_context!())
        .expect("error while running Inspectman");
}
