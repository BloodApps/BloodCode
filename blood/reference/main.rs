//! The Rust side of `blood/compare.sh`: runs the original code of the engine and prints the same
//! text as `blood/compare/main.blood`. `make` also writes the test files for both.
#![allow(dead_code)]

#[path = "../../engine/src/catalog.rs"]
mod catalog;
#[path = "../../engine/src/gguf.rs"]
mod gguf;
#[path = "../../engine/src/json.rs"]
mod json;
#[path = "../../engine/src/local.rs"]
mod local;
#[cfg_attr(windows, path = "../../engine/src/win32.rs")]
#[cfg_attr(not(windows), path = "../../engine/src/posix.rs")]
mod os;
#[path = "../../engine/src/tokenizer.rs"]
mod tokenizer;

mod files;

// What local.rs names from the rest of the engine. The checks of a file do not use it.
mod ipc {
    pub fn log(_: &str, _: String) {}
}
mod quant {
    pub fn supported(_: u32) -> bool {
        true
    }
}
mod runtime {
    pub fn models_dir() -> std::path::PathBuf {
        "".into()
    }
}

use gguf::{Gguf, Model, Value};
use std::fmt::Write as _;
use std::io::Write as _;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let (command, list) = match args[..] {
        ["make", dir] => return files::make(dir),
        [command, list] => (command, std::fs::read_to_string(list).expect("the list cannot be read")),
        _ => panic!("usage: reference dump|describe|check LIST, or reference make DIR"),
    };
    let mut stdout = std::io::stdout().lock();
    for path in list.lines() {
        let text = match command {
            "dump" => Gguf::open(path).map(|g| dump(&g)),
            "describe" => Model::open(path).map(|m| gguf::describe(&m)),
            "check" => check(path),
            _ => panic!("unknown command {command}"),
        };
        let text = text.unwrap_or_else(|e| format!("error: {}\n", without_reason(&e, path)));
        write!(stdout, "== {path}\n{text}").unwrap();
    }
}

/// The reason why the system cannot open a file has another text in Blood, so it is left out.
fn without_reason(error: &str, path: &str) -> String {
    let open = format!("open {path}");
    if error.starts_with(&open) { open } else { error.to_string() }
}

/// Errors about the kind of model are not about the file, so they count as "ok".
fn check(path: &str) -> Result<String, String> {
    let kind = ["This file uses the architecture", "was made without the PLE table", "does not contain everything", "uses the tokenizer", "is damaged or was converted incorrectly"];
    match local::check(path.as_ref()) {
        Err(e) if !kind.iter().any(|k| e.contains(k)) => Err(e),
        _ => Ok("ok\n".into()),
    }
}

fn dump(g: &Gguf) -> String {
    let mut out = format!("version {}\ndata_offset {}\nfile_len {}\ncomplete {}\n", g.version, g.data_offset, g.file_len, g.complete);
    for (key, value) in &g.kv {
        write!(out, "kv {}", text(key)).unwrap();
        put_value(&mut out, value);
    }
    for t in &g.tensors {
        write!(out, "tensor {}", text(&t.name)).unwrap();
        t.dims.iter().for_each(|d| write!(out, " {d}").unwrap());
        writeln!(out, " type {} {} offset {} elements {} bytes {}", t.ggml_type, t.type_name(), t.offset, t.n_elements, t.n_bytes).unwrap();
    }
    out
}

fn put_value(out: &mut String, v: &Value) {
    write!(out, " {}", v.type_name()).unwrap();
    if let Some(a) = v.as_arr() {
        writeln!(out, " {}", a.len()).unwrap();
        a.iter().for_each(|v| put_value(out, v));
        return;
    }
    if let Some(s) = v.as_str() {
        writeln!(out, " {}", text(s)).unwrap();
        return;
    }
    if let Value::F32(x) = v {
        write!(out, " bits={}", x.to_bits()).unwrap();
    }
    if let Some(n) = v.as_u64() {
        write!(out, " u64={n}").unwrap();
    }
    if let Some(n) = v.as_i64() {
        write!(out, " i64={n}").unwrap();
    }
    if let Some(x) = v.as_f64() {
        write!(out, " f64={}", x.to_bits()).unwrap();
    }
    out.push('\n');
}

fn text(s: &str) -> String {
    let mut out = String::from("\"");
    for b in s.bytes() {
        match b {
            b'"' | b'\\' => write!(out, "\\x{b:02x}").unwrap(),
            b' '..=b'~' => out.push(b as char),
            _ => write!(out, "\\x{b:02x}").unwrap(),
        }
    }
    out + "\""
}
