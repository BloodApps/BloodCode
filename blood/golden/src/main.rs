//! Writes the parts of the Blood code that come from the Rust engine: the tables and the expected test results.
//! Run it after a change here: cargo run --release --locked --manifest-path blood/golden/Cargo.toml
//! `-- bench` after it measures the Rust kernels instead.

#[allow(dead_code)]
#[path = "../../../engine/src/gguf.rs"]
mod gguf;
#[path = "../../../engine/src/iq1grid.rs"]
mod iq1grid;
#[path = "../../../engine/src/iqgrid.rs"]
mod iqgrid;
#[allow(dead_code)]
#[path = "../../../engine/src/quant.rs"]
mod quant;
#[allow(dead_code)]
#[path = "../../../engine/src/kernels.rs"]
mod kernels;
#[allow(dead_code)]
#[path = "../../../engine/src/neon.rs"]
#[cfg(target_arch = "aarch64")]
mod neon;
#[allow(dead_code)]
#[path = "../../../engine/src/pool.rs"]
mod pool;
#[path = "../../../engine/src/simd.rs"]
mod simd;

mod bench;
mod formats;
mod kernel_tests;
mod tables;

fn note(namespace: &str) -> String {
    format!("// Generated from the Rust engine by blood/golden. Do not edit.\nnamespace {namespace}\n")
}

fn main() -> std::io::Result<()> {
    match std::env::args().nth(1).as_deref() {
        Some("bench") => return Ok(bench::run()),
        Some("exact") => return Ok(assert!(kernel_tests::exact_is_exact())),
        _ => {}
    }
    let exact = std::process::Command::new(std::env::current_exe()?).arg("exact").env("BLOOD_EXACT", "1").status()?;
    assert!(exact.success());
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
    std::fs::write(dir.join("quant/grids.blood"), tables::file())?;
    std::fs::write(dir.join("quant/formats_golden_tests.blood"), formats::file())?;
    std::fs::write(dir.join("kernels/bench/kernels_golden_tests.blood"), kernel_tests::file())
}
