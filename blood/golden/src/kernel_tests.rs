//! What the kernels must return, for kernels_tests.blood. The tests build the same inputs.

use crate::formats::{fnv, random, FNV};
use crate::kernels::{self, Q8Act, Q8K};
use crate::{gguf, quant};
use std::fmt::Write;

/// Rows for each case. Each one is multiplied with VECTORS vectors, and the one before the last is all zeros.
const ROWS: usize = 8;
const VECTORS: usize = 8;

/// The types with a kernel for `dot_row`, and those with a kernel for `dot_k`.
pub const ROW_TYPES: [u32; 6] = [0, 30, 2, 8, 39, 12];
pub const K_TYPES: [u32; 11] = [12, 13, 14, 16, 17, 18, 19, 21, 22, 23, 29];

/// Random blocks with scales that are neither huge nor NaN. With `tiny`, every fourth one has the smallest scales there are:
/// numbers of 16 bits without an exponent, or the bytes 0 and 1 of MXFP4. They are too slow for the measurements.
pub fn rows(ty: u32, seed: u64, blocks: usize, tiny: bool) -> Vec<u8> {
    let (_, _, bytes) = gguf::type_info(ty).unwrap();
    let mut b = random(seed, blocks * bytes as usize);
    // Where the numbers of 16 bits are that must be small: clears the high bits of the exponent.
    let small: &[usize] = match ty {
        1 | 30 => &[0],
        0 => &[2],
        3 | 7 | 12 | 13 => &[0, 2],
        10 => &[80, 82],
        11 => &[108],
        14 => &[208],
        29 | 39 => &[],
        _ => &[0],
    };
    for (i, c) in b.chunks_mut(bytes as usize).enumerate() {
        let tiny = tiny && i % 4 == 3;
        for &at in small {
            c[at + 1] = c[at + 1] & 0x83 | if tiny { 0 } else { 0x30 };
        }
        match ty {
            29 if tiny => {
                c[55] &= 0x8F;
                c[53] &= 0x3F;
            }
            29 => c[55] &= 0xBF,
            39 if tiny => c[0] = (i / 4 % 2) as u8,
            39 => c[0] = 100 + (c[0] & 15),
            _ => {}
        }
    }
    b
}

/// Numbers with a sign and a fraction.
pub fn values(seed: u64, n: usize) -> Vec<f32> {
    random(seed, 2 * n).chunks(2).map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 * 0.001).collect()
}

pub fn file() -> String {
    let mut s = crate::note("kernels.bench");
    s.push_str("\n/// The hash of all results for `cols` values. `first` holds the bits of the first row with each vector.\n");
    writeln!(s, "@derive(Copy)\nstruct Products {{ id: u32, cols: u64, hash: u64, first: [u32; {VECTORS}] }}").unwrap();
    k_products(&mut s);
    row_products(&mut s);
    decoded(&mut s);
    floats(&mut s);
    quantized(&mut s);
    s
}

/// Says if BLOOD_EXACT is respected. The engine reads it only once, so this needs its own process.
pub fn exact_is_exact() -> bool {
    (0..=255).all(|ty| !kernels::k_path(ty, 256) && !kernels::needs_q8(ty))
}

fn hash(v: &[f32]) -> u64 {
    // Which NaN a calculation returns depends on the CPU, so no case may have one.
    assert!(v.iter().all(|v| v.is_finite()));
    v.iter().fold(FNV, |h, v| fnv(h, v.to_bits()))
}

fn vectors(cols: usize) -> Vec<f32> {
    let mut x = values(cols as u64, cols * VECTORS);
    x[cols * (VECTORS - 2)..cols * (VECTORS - 1)].fill(0.0);
    x
}

fn table(s: &mut String, name: &str, cases: &[(u32, usize, Vec<f32>)]) {
    writeln!(s, "\nconst GOLDEN_{name}: [Products; {}] = [", cases.len()).unwrap();
    for (ty, cols, r) in cases {
        let first: Vec<String> = r[..VECTORS].iter().map(|v| format!("{:#010x}", v.to_bits())).collect();
        writeln!(s, "    Products {{ id: {ty}, cols: {cols}, hash: {:#018x}, first: [{}] }},", hash(r), first.join(", ")).unwrap();
    }
    s.push_str("]\n");
}

fn k_products(s: &mut String) {
    let mut cases = Vec::new();
    for ty in K_TYPES {
        for cols in [256, 768, 4096] {
            assert!(kernels::k_path(ty, cols));
            let m = rows(ty, ty as u64, ROWS * cols / 256, true);
            let x = vectors(cols);
            let q: Vec<Q8K> = x.chunks(cols).map(kernels::quantize_k).collect();
            let q: Vec<&Q8K> = q.iter().collect();
            let mut all = Vec::new();
            for row in m.chunks(m.len() / ROWS) {
                let one: Vec<f32> = q.iter().map(|q| kernels::dot_k(ty, row, q)).collect();
                // One kernel in Blood stands for all of these.
                for n in 1..=VECTORS {
                    let mut out = [0f32; VECTORS];
                    kernels::dot_k_multi(ty, row, &q[..n], &mut out[..n]);
                    assert_eq!(out[..n], one[..n]);
                    kernels::dot_deep(ty, row, &q[..n], &mut out[..n]);
                    assert_eq!(out[..n], one[..n]);
                }
                all.extend(one);
            }
            cases.push((ty, cols, all));
        }
    }
    table(s, "K", &cases);
}

/// `dot_row` with quantized vectors, and `dot_rows_multi` with one to eight vectors, one after the other.
fn row_products(s: &mut String) {
    let (mut one, mut several) = (Vec::new(), Vec::new());
    for ty in ROW_TYPES {
        let (_, len, _) = gguf::type_info(ty).unwrap();
        let sizes: &[usize] = match len {
            1 => &[1, 7, 8, 37, 1000],
            32 => &[32, 96, 1024],
            _ => &[256, 768, 4096],
        };
        for &cols in sizes {
            let m = rows(ty, ty as u64 + 1, ROWS * cols / len as usize, true);
            let x = vectors(cols);
            let x: Vec<&[f32]> = x.chunks(cols).collect();
            let q: Vec<Q8Act> = x.iter().map(|x| kernels::quantize(x)).collect();
            let q: Vec<Option<&Q8Act>> = q.iter().map(|q| kernels::needs_q8(ty).then_some(q)).collect();
            let (mut all_one, mut all_several) = (Vec::new(), Vec::new());
            for row in m.chunks(m.len() / ROWS) {
                all_one.extend((0..VECTORS).map(|t| kernels::dot_row(ty, row, x[t], q[t], &mut Vec::new())));
                for n in (1..=VECTORS).rev() {
                    let mut out = [0f32; VECTORS];
                    kernels::dot_rows_multi(ty, row, &x[..n], &q[..n], &mut out[..n], &mut Vec::new());
                    all_several.extend(&out[..n]);
                }
            }
            one.push((ty, cols, all_one));
            several.push((ty, cols, all_several));
        }
    }
    table(s, "ROW", &one);
    table(s, "ROWS_MULTI", &several);
}

/// `dot_row` without a quantized vector, for every type.
fn decoded(s: &mut String) {
    let mut cases = Vec::new();
    for ty in (0..=255).filter(|&t| quant::supported(t)) {
        let (_, len, _) = gguf::type_info(ty).unwrap();
        let cols = 3 * len as usize;
        let m = rows(ty, ty as u64 + 2, 3 * ROWS, true);
        let x = vectors(cols);
        let all = m.chunks(m.len() / ROWS).flat_map(|row| x.chunks(cols).map(|x| kernels::dot_row(ty, row, x, None, &mut Vec::new())).collect::<Vec<_>>());
        cases.push((ty, cols, all.collect()));
    }
    table(s, "DECODED", &cases);
}

fn floats(s: &mut String) {
    s.push_str("\n/// The bits of `dot_ff` and the hash of what `axpy` writes, for vectors of `n` values.\n@derive(Copy)\nstruct Floats { n: u64, dot: u32, axpy: u64 }\n\n");
    let sizes = [0, 1, 7, 8, 9, 31, 32, 33, 1000];
    writeln!(s, "const GOLDEN_FLOATS: [Floats; {}] = [", sizes.len()).unwrap();
    for n in sizes {
        let (x, mut y) = (values(1, n), values(2, n));
        let dot = kernels::dot_ff(&x, &y).to_bits();
        kernels::axpy(0.7, &x, &mut y);
        writeln!(s, "    Floats {{ n: {n}, dot: {dot:#010x}, axpy: {:#018x} }},", hash(&y)).unwrap();
    }
    s.push_str("]\n");
}

fn quantized(s: &mut String) {
    let bytes = |q: &[i8]| q.iter().fold(FNV, |h, &v| fnv(h, v as u8 as u32));
    let bits = |d: &[f32]| d.iter().fold(FNV, |h, v| fnv(h, v.to_bits()));
    s.push_str("\n/// Hashes of the values, the scales and the sums.\n@derive(Copy, Eq, Show)\nstruct Quantized { q: u64, d: u64, sum: u64 }\n\n");
    for (name, x) in [("RANDOM", values(3, 4096)), ("TIES", ties())] {
        let a = kernels::quantize(&x);
        let sum = a.sum.iter().fold(FNV, |h, &v| fnv(h, v as u32));
        writeln!(s, "const GOLDEN_Q8_{name}: Quantized = Quantized {{ q: {:#018x}, d: {:#018x}, sum: {sum:#018x} }}", bytes(&a.q), bits(&a.d)).unwrap();
        let k = kernels::quantize_k(&x);
        let sum = k.bsum.iter().fold(FNV, |h, &v| fnv(h, v as i32 as u32));
        writeln!(s, "const GOLDEN_Q8K_{name}: Quantized = Quantized {{ q: {:#018x}, d: {:#018x}, sum: {sum:#018x} }}", bytes(&k.q), bits(&k.d)).unwrap();
    }
    let odd = kernels::quantize(&odd());
    let q: Vec<String> = odd.q.iter().map(|v| v.to_string()).collect();
    writeln!(s, "\n/// What `quantize` makes of NaN, infinite and tiny numbers.\nconst GOLDEN_ODD: [i8; {}] = [{}]", q.len(), q.join(", ")).unwrap();
    let d: Vec<String> = odd.d.iter().map(|v| format!("{:#010x}", v.to_bits())).collect();
    writeln!(s, "const GOLDEN_ODD_SCALES: [u32; {}] = [{}]", d.len(), d.join(", ")).unwrap();
}

/// Halves, and the numbers right below and above them. The 127 in each block makes the scale 1.
fn ties() -> Vec<f32> {
    let half = |i: usize| (i / 6) as f32 + 0.5;
    let near = |i: usize| match i % 6 {
        0 => half(i),
        1 => -half(i),
        2 => half(i).next_down(),
        3 => -half(i).next_down(),
        4 => half(i).next_up(),
        _ => -half(i).next_up(),
    };
    (0..768).map(|i| if i % 32 == 31 { 127.0 } else { near(i) }).collect()
}

/// One block with NaN, one with infinite numbers too, one so small that the inverse of the scale is infinite.
fn odd() -> Vec<f32> {
    let mut x = values(4, 96);
    x[3] = f32::NAN;
    x[31] = f32::NAN;
    x[40] = f32::INFINITY;
    x[41] = f32::NEG_INFINITY;
    x[42] = f32::NAN;
    for v in &mut x[64..] {
        *v *= 1e-41;
    }
    x[70] = 0.0;
    x
}
