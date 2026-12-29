//! Runs some shaders with the engine's own Vulkan code and writes the shaders, the input and the
//! output to a folder. `blood/compare` does the same in Blood and compares the output.

// Everything the engine has for Vulkan, not a copy. This program uses only a part of it.
macro_rules! engine {
    ($($name:ident $path:literal)*) => { $(#[allow(dead_code, unused_imports, unused_macros)] #[path = $path] mod $name;)* };
}
engine! {
    gguf "../../../../engine/src/gguf.rs"
    gpu "../../../../engine/src/gpu.rs"
    hw "../../../../engine/src/hw/mod.rs"
    iq1grid "../../../../engine/src/iq1grid.rs"
    iqgrid "../../../../engine/src/iqgrid.rs"
    json "../../../../engine/src/json.rs"
    pool "../../../../engine/src/pool.rs"
    quant "../../../../engine/src/quant.rs"
    simd "../../../../engine/src/simd.rs"
}
#[cfg(target_arch = "aarch64")]
engine! { neon "../../../../engine/src/neon.rs" }
#[cfg(windows)]
engine! { os "../../../../engine/src/win32.rs" }
#[cfg(not(windows))]
engine! { os "../../../../engine/src/posix.rs" }

use ash::vk::Buffer;
use gpu::{Gpu, GpuWeight, Push};
use std::path::PathBuf;

type Outcome<T> = Result<T, String>;

/// Always the same sequence, so that every run compares the same numbers.
struct Random(u64);

impl Random {
    /// The generator xorshift64*.
    fn next(&mut self) -> u32 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        (self.0.wrapping_mul(0x2545F4914F6CDD1D) >> 32) as u32
    }

    fn bytes(&mut self, count: usize) -> Vec<u8> {
        (0..count).map(|_| self.next() as u8).collect()
    }

    /// Numbers between -1 and 1.
    fn floats(&mut self, count: usize) -> Vec<f32> {
        (0..count).map(|_| self.next() as f32 / u32::MAX as f32 * 2.0 - 1.0).collect()
    }
}

fn bytes_of(values: &[f32]) -> Vec<u8> {
    values.iter().flat_map(|v| v.to_le_bytes()).collect()
}

struct Reference {
    gpu: Gpu,
    folder: PathBuf,
}

impl Reference {
    fn save(&self, file: &str, bytes: &[u8]) -> Outcome<()> {
        std::fs::write(self.folder.join(file), bytes).map_err(|e| format!("{file}: {e}"))
    }

    fn input(&mut self, file: &str, bytes: &[u8]) -> Outcome<(u64, Buffer)> {
        self.save(file, bytes)?;
        let (address, buffer) = self.gpu.buffer(bytes.len() as u64)?;
        self.gpu.upload(buffer, 0, bytes)?;
        Ok((address, buffer))
    }

    /// A buffer full of NaN, so that numbers which the shader does not write are noticed.
    fn output(&mut self, count: usize) -> Outcome<(u64, Buffer)> {
        let size = (count * 4) as u64;
        let (address, buffer) = self.gpu.buffer(size)?;
        self.gpu.fill_u32(buffer, size, f32::NAN.to_bits());
        self.gpu.submit_wait()?;
        Ok((address, buffer))
    }

    /// Runs what was dispatched and saves the shader and its output.
    fn finish(&mut self, name: &str, shader: &[u8], output: Buffer, count: usize) -> Outcome<()> {
        self.gpu.submit_wait()?;
        let values = self.gpu.download_f32(output, 0, count)?;
        let zeros = values.iter().filter(|v| **v == 0.0).count();
        if values.iter().any(|v| !v.is_finite()) || values.iter().all(|v| *v == values[0]) || zeros * 2 > count {
            return Err(format!("{name}: the output is not finite, constant or mostly zero"));
        }
        self.save(&format!("{name}.spv"), shader)?;
        self.save(&format!("{name}.out"), &bytes_of(&values))?;
        println!("Rust ran {name}: {count} numbers");
        Ok(())
    }
}

// The sizes are not multiples of the tiles and strides differ from the sizes, so that a wrong
// number in the push constants or groups changes the output. `cases.blood` has the same sizes.

fn mm(r: &mut Reference, random: &mut Random) -> Outcome<()> {
    let (rows, cols, tokens, stride) = (100, 256, 70, 288);
    let (qs, _) = r.input("mm.qs", &random.bytes(rows * cols))?;
    let scales: Vec<f32> = random.floats(rows * cols / 32).iter().map(|v| 0.01 + v.abs() * 0.01).collect();
    let (sc, _) = r.input("mm.sc", &bytes_of(&scales))?;
    let (x, _) = r.input("mm.x", &bytes_of(&random.floats(tokens * stride)))?;
    let (y, out) = r.output(tokens * rows)?;
    let weight = GpuWeight { kind: "mv_q8", qs, sc, rows, cols };
    gpu::mm_tiled(&mut r.gpu, &weight, x, y, tokens, stride, rows, false);
    r.finish("mm", gpu::MM, out, tokens * rows)
}

fn mv_q4k(r: &mut Reference, random: &mut Random) -> Outcome<()> {
    let (all_rows, cols, first_row, rows) = (96, 1024, 32, 64);
    let mut blocks = random.bytes(all_rows * cols / 256 * 144);
    // Each block starts with two scales as f16. These are between 0.001 and 0.002.
    for block in blocks.chunks_exact_mut(144) {
        for scale in block[..4].chunks_exact_mut(2) {
            scale[1] = 0x14 | (scale[1] & 3);
        }
    }
    let (qs, _) = r.input("mv_q4k.w", &blocks)?;
    let (x, _) = r.input("mv_q4k.x", &bytes_of(&random.floats(cols)))?;
    let (y, out) = r.output(rows)?;
    let weight = GpuWeight { kind: "mv_q4k", qs, sc: 0, rows: all_rows, cols };
    gpu::mv(&mut r.gpu, &weight, x, y, first_row, rows, false, 1.0);
    r.finish("mv_q4k", gpu::MV_Q4K, out, rows)
}

fn rmsnorm(r: &mut Reference, random: &mut Random) -> Outcome<()> {
    let (groups, size) = (48, 640);
    let (x, _) = r.input("rmsnorm.x", &bytes_of(&random.floats(groups * size)))?;
    let (w, _) = r.input("rmsnorm.w", &bytes_of(&random.floats(size)))?;
    let (y, out) = r.output(groups * size)?;
    let push = Push::new().addr(x).addr(w).addr(y).u32(size as u32).u32(size as u32).f32(1e-6);
    r.gpu.dispatch("rmsnorm", &push, groups as u32);
    r.finish("rmsnorm", gpu::RMSNORM, out, groups * size)
}

/// Changes `x` in place.
fn t_rope(r: &mut Reference, random: &mut Random) -> Outcome<()> {
    let (rows, heads) = (5, 3);
    let count = rows * heads * 128;
    let input = bytes_of(&random.floats(count));
    let mut table = Vec::new();
    for row in 0..rows {
        let angles: Vec<f32> = (0..64).map(|i| (row + 1) as f32 / 10000f32.powf(i as f32 / 64.0)).collect();
        table.extend(angles.iter().map(|a| a.cos()));
        table.extend(angles.iter().map(|a| a.sin()));
    }
    let (x, buffer) = r.input("t_rope.x", &input)?;
    let (tab, _) = r.input("t_rope.tab", &bytes_of(&table))?;
    let push = Push::new().addr(x).addr(tab).u32(rows as u32).u32(heads as u32).f32(-1.0);
    r.gpu.dispatch("t_rope", &push, (rows * heads * 64).div_ceil(256) as u32);
    r.gpu.submit_wait()?;
    if bytes_of(&r.gpu.download_f32(buffer, 0, count)?) == input {
        return Err("t_rope: the shader changed nothing".into());
    }
    r.finish("t_rope", gpu::T_ROPE, buffer, count)
}

fn ix_attn(r: &mut Reference, random: &mut Random) -> Outcome<()> {
    let (queries, keys, heads, heads_per_key) = (70, 100, 4, 2);
    let (stride, key_stride) = (heads * 128, heads / heads_per_key * 128);
    let (q, _) = r.input("ix_attn.q", &bytes_of(&random.floats(queries * stride)))?;
    let (k, _) = r.input("ix_attn.k", &bytes_of(&random.floats(keys * key_stride)))?;
    let (v, _) = r.input("ix_attn.v", &bytes_of(&random.floats(keys * key_stride)))?;
    let (o, out) = r.output(queries * stride)?;
    let mut push = Push::new().addr(q).addr(k).addr(v).addr(o);
    let (causal, position) = (1, 0);
    for value in [queries, keys, stride, key_stride, stride, heads_per_key, causal, position] {
        push = push.u32(value as u32);
    }
    r.gpu.add_pipeline("ix_attn", gpu::IX_ATTN)?;
    r.gpu.dispatch2("ix_attn", &push.f32(1.0 / 128f32.sqrt()), queries.div_ceil(64) as u32, heads as u32);
    r.finish("ix_attn", gpu::IX_ATTN, out, queries * stride)
}

fn run(folder: PathBuf) -> Outcome<()> {
    let mut r = Reference { gpu: Gpu::new(0)?, folder };
    r.save("card", r.gpu.name.as_bytes())?;
    println!("Rust uses {}", r.gpu.name);
    let mut random = Random(0x2026);
    for case in [mm, mv_q4k, rmsnorm, t_rope, ix_attn] {
        case(&mut r, &mut random)?;
    }
    Ok(())
}

fn main() {
    let folder = std::env::args().nth(1).expect("usage: reference <folder>");
    if let Err(e) = run(folder.into()) {
        eprintln!("{e}");
        std::process::exit(1);
    }
}
