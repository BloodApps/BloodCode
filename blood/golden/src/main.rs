//! Writes the parts of blood/quant that come from the Rust engine: the tables and the expected test results.
//! Run it after a change here: cargo run --release --locked --manifest-path blood/golden/Cargo.toml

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

mod formats;
mod tables;

const NOTE: &str = "// Generated from the Rust engine by blood/golden. Do not edit.\nnamespace quant\n";

fn main() -> std::io::Result<()> {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../quant");
    std::fs::write(dir.join("grids.blood"), tables::file())?;
    std::fs::write(dir.join("formats_golden_tests.blood"), formats::file())
}
