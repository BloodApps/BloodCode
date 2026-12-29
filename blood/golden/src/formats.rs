//! What dequantize and its helpers must return, for quant_tests.blood. The tests build the same inputs.

use crate::{gguf, quant};
use std::fmt::Write;

/// Random blocks per type: enough to use nearly every entry of the largest grid.
const BLOCKS: usize = 512;

pub fn file() -> String {
    let mut s = crate::note("quant");
    types(&mut s);
    conversions(&mut s);
    dequantize(&mut s);
    refused(&mut s);
    stats(&mut s);
    s
}

fn types(s: &mut String) {
    s.push_str("\nstruct TypeRow { info: TypeInfo, supported: bool }\n\nconst GOLDEN_TYPES: [TypeRow; ");
    let known: Vec<u32> = (0..=255).filter(|&t| gguf::type_info(t).is_some()).collect();
    writeln!(s, "{}] = [", known.len()).unwrap();
    for ty in known {
        let (name, len, bytes) = gguf::type_info(ty).unwrap();
        let info = format!("TypeInfo {{ id: {ty}, name: \"{name}\", block_len: {len}, block_bytes: {bytes} }}");
        writeln!(s, "    TypeRow {{ info: {info}, supported: {} }},", quant::supported(ty)).unwrap();
    }
    s.push_str("]\n");
}

/// Every input there is. NaN keeps its bits here, because nothing is calculated with it.
fn conversions(s: &mut String) {
    s.push('\n');
    let mut line = |name: &str, bits: &mut dyn Iterator<Item = u32>| writeln!(s, "const GOLDEN_{name}: u64 = {:#018x}", bits.fold(FNV, fnv)).unwrap();
    line("F16", &mut (0..=u16::MAX).map(|h| quant::f16_to_f32(h).to_bits()));
    line("BF16", &mut (0..=u16::MAX).map(|h| quant::bf16_to_f32(h).to_bits()));
    line("E8M0_HALF", &mut (0..=u8::MAX).map(|e| quant::e8m0_half(e).to_bits()));
    line("KSIGNS", &mut quant::KSIGNS.iter().map(|&v| v as u32));
}

fn dequantize(s: &mut String) {
    s.push_str("\n/// `first` holds the bits of the first values.\n@derive(Copy)\nstruct Decoded { id: u32, hash: u64, first: [u32; 4] }\n\n");
    let types: Vec<u32> = (0..=255).filter(|&t| quant::supported(t)).collect();
    writeln!(s, "const GOLDEN_DEQUANTIZE: [Decoded; {}] = [", types.len()).unwrap();
    for ty in types {
        let (_, len, bytes) = gguf::type_info(ty).unwrap();
        let src = blocks(ty as u64 + 1, bytes as usize);
        let mut out = vec![0f32; (BLOCKS + 2) * len as usize];
        let n = out.len();
        quant::dequantize(ty, &src, n, &mut out).unwrap();
        let copied = matches!(ty, 0 | 1 | 30);
        let bits: Vec<u32> = out.iter().map(|&v| if copied { v.to_bits() } else { calculated(v) }).collect();
        let hash = bits.iter().copied().fold(FNV, fnv);
        writeln!(s, "    Decoded {{ id: {ty}, hash: {hash:#018x}, first: [{:#010x}, {:#010x}, {:#010x}, {:#010x}] }},", bits[0], bits[1], bits[2], bits[3]).unwrap();
    }
    s.push_str("]\n");
}

fn refused(s: &mut String) {
    let cases = [
        // (type, bytes in, n, room out)
        (4, 0, 0, 0),
        (9, 36, 32, 32),
        (15, 292, 256, 256),
        (24, 1, 1, 1),
        (25, 2, 1, 1),
        (26, 4, 1, 1),
        (27, 8, 1, 1),
        (28, 8, 1, 1),
        (31, 0, 0, 0),
        (40, 0, 0, 0),
        (u32::MAX, 0, 0, 0),
        (0, 7, 2, 2),
        (1, 4, 2, 1),
        (2, 18, 31, 32),
        (2, 17, 32, 32),
        (2, 18, 32, 31),
        (39, 0, 32, 32),
        (12, 144, 128, 256),
        (12, 287, 512, 512),
        (29, 56, 256, 255),
    ];
    s.push_str("\nstruct Refused { id: u32, src: u64, n: u64, out: u64, text: str }\n\n");
    writeln!(s, "const GOLDEN_REFUSED: [Refused; {}] = [", cases.len()).unwrap();
    for (ty, src, n, out) in cases {
        let text = quant::dequantize(ty, &vec![0; src], n, &mut vec![0.0; out]).unwrap_err();
        writeln!(s, "    Refused {{ id: {ty}, src: {src}, n: {n}, out: {out}, text: \"{text}\" }},").unwrap();
    }
    s.push_str("]\n");
}

fn stats(s: &mut String) {
    // Any bits at all, so some are NaN or infinite. Then small numbers, one number and none.
    let any: Vec<f32> = random(1, 4096).chunks(4).map(|b| f32::from_le_bytes(b.try_into().unwrap())).collect();
    let small: Vec<f32> = random(2, 1000).iter().map(|&b| b as i8 as f32 * 0.1).collect();
    let cases: [(&str, &[f32]); 5] = [("ANY", &any), ("SMALL", &small), ("ONE", &small[..1]), ("NONE", &[]), ("NON_FINITE", &[f32::NAN, f32::INFINITY, f32::NEG_INFINITY])];
    s.push_str("\n/// `Stats` with the bits of its floats.\n@derive(Copy, Eq, Show)\nstruct StatsBits { n: u64, min: u32, max: u32, mean: u64, std: u64, non_finite: u64 }\n\n");
    for (name, v) in cases {
        let t = quant::stats(v);
        let (min, max, mean, std) = (t.min.to_bits(), t.max.to_bits(), t.mean.to_bits(), t.std.to_bits());
        writeln!(s, "const GOLDEN_STATS_{name}: StatsBits = StatsBits {{ n: {}, min: {min:#010x}, max: {max:#010x}, mean: {mean:#018x}, std: {std:#018x}, non_finite: {} }}", t.n, t.non_finite).unwrap();
    }
}

/// Random blocks, then one of zeros and one with every bit set.
fn blocks(seed: u64, bytes: usize) -> Vec<u8> {
    let mut b = random(seed, BLOCKS * bytes);
    b.resize(b.len() + bytes, 0);
    b.resize(b.len() + bytes, 0xFF);
    b
}

/// Xorshift. quant_tests.blood has the same.
pub fn random(seed: u64, n: usize) -> Vec<u8> {
    let mut x = seed;
    let next = |_| {
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        (x >> 32) as u8
    };
    // The first numbers of a small seed are mostly zeros.
    (0..n + 16).map(next).skip(16).collect()
}

/// The bits of a calculated value. Which NaN a calculation returns depends on the CPU, so all become one.
pub fn calculated(v: f32) -> u32 {
    if v.is_nan() { 0x7FC0_0000 } else { v.to_bits() }
}

pub const FNV: u64 = 0xcbf2_9ce4_8422_2325;

pub fn fnv(h: u64, bits: u32) -> u64 {
    (h ^ bits as u64).wrapping_mul(0x100_0000_01b3)
}
