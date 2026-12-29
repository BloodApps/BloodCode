// Compiles the shaders with the engine's own build script.
mod engine {
    include!("../../../engine/build.rs");
    pub fn run() {
        main()
    }
}

fn main() {
    let engine = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../engine");
    println!("cargo:rerun-if-changed={engine}/shaders");
    println!("cargo:rerun-if-changed={engine}/build.rs");
    std::env::set_var("CARGO_MANIFEST_DIR", engine);
    engine::run();
}
