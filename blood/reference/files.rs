//! Writes the test files. They are the same on every run.

use crate::gguf::TYPES;
use crate::texts::{PARTS, TEXTS};
use std::fs;
use std::path::PathBuf;

/// The bytes of a GGUF file, right or wrong.
#[derive(Clone)]
struct File {
    version: u32,
    kv: Vec<Vec<u8>>,
    tensors: Vec<Vec<u8>>,
    data: usize,
}

const U32: u32 = 4;
const STR: u32 = 8;
const ARR: u32 = 9;

fn string(s: &[u8]) -> Vec<u8> {
    [&(s.len() as u64).to_le_bytes(), s].concat()
}

/// An array of `n` elements of type `ty`, without its own type.
fn array(ty: u32, n: u64, items: &[u8]) -> Vec<u8> {
    [&ty.to_le_bytes()[..], &n.to_le_bytes(), items].concat()
}

fn tensor(name: &[u8], dims: &[u64], ty: u32, offset: u64) -> Vec<u8> {
    let dims_bytes: Vec<u8> = dims.iter().flat_map(|d| d.to_le_bytes()).collect();
    [&string(name)[..], &(dims.len() as u32).to_le_bytes(), &dims_bytes, &ty.to_le_bytes(), &offset.to_le_bytes()].concat()
}

impl File {
    fn new() -> File {
        File { version: 3, kv: Vec::new(), tensors: Vec::new(), data: 0 }
    }
    fn kv(mut self, key: &str, ty: u32, value: &[u8]) -> File {
        self.kv.push([&string(key.as_bytes())[..], &ty.to_le_bytes(), value].concat());
        self
    }
    fn str(self, key: &str, value: &str) -> File {
        self.kv(key, STR, &string(value.as_bytes()))
    }
    fn u32(self, key: &str, value: u32) -> File {
        self.kv(key, U32, &value.to_le_bytes())
    }
    fn tensor(mut self, name: &str, dims: &[u64], ty: u32, offset: u64) -> File {
        self.tensors.push(tensor(name.as_bytes(), dims, ty, offset));
        self
    }
    fn data(mut self, len: usize) -> File {
        self.data = len;
        self
    }
    /// The header with other counts than there are entries.
    fn header(&self, tensors: u64, kv: u64) -> Vec<u8> {
        let mut b = b"GGUF".to_vec();
        b.extend(self.version.to_le_bytes());
        b.extend(tensors.to_le_bytes());
        b.extend(kv.to_le_bytes());
        b.extend(self.kv.concat());
        b.extend(self.tensors.concat());
        b
    }
    /// The whole file. The data starts at a multiple of 32.
    fn bytes(&self) -> Vec<u8> {
        let mut b = self.header(self.tensors.len() as u64, self.kv.len() as u64);
        if self.data > 0 {
            b.resize(b.len().next_multiple_of(32) + self.data, 0xa5);
        }
        b
    }
}

struct Dir {
    path: PathBuf,
    list: Vec<String>,
}

impl Dir {
    fn put(&mut self, name: &str, bytes: &[u8]) {
        let path = self.path.join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, bytes).unwrap();
        self.list(name);
    }
    fn add(&mut self, name: &str, file: File) {
        self.put(&format!("{name}.gguf"), &file.bytes());
    }
    /// Compares this path, too, even if there is no file.
    fn list(&mut self, name: &str) {
        self.list.push(name.to_string());
    }
}

pub fn make(dir: &str) {
    let mut d = Dir { path: dir.into(), list: Vec::new() };
    values(&mut d);
    headers(&mut d);
    tensors(&mut d);
    splits(&mut d);
    let made = d.list.len();
    mutations(&mut d);
    fs::write(d.path.join("list.txt"), d.list.join("\n") + "\n").unwrap();
    println!("{made} written files and {} damaged ones", d.list.len() - made);

    d.list.clear();
    vocabularies(&mut d);
    fs::write(d.path.join("vocabularies.txt"), d.list.join("\n") + "\n").unwrap();
    fs::write(d.path.join("rules.txt"), "qwen\nllama3\no200k\ndeepseek\n").unwrap();
    println!("{} small vocabularies", d.list.len());
}

/// One value of every type, for `values` and `mutations`.
fn scalars() -> File {
    File::new()
        .kv("u8", 0, &[200])
        .kv("i8", 1, &[200])
        .kv("u16", 2, &50000u16.to_le_bytes())
        .kv("i16", 3, &(-2i16).to_le_bytes())
        .u32("u32", 4_000_000_000)
        .kv("i32", 5, &(-3i32).to_le_bytes())
        .kv("f32", 6, &0.1f32.to_le_bytes())
        .kv("bool", 7, &[1])
        .str("str", "Grüße\n\"\\\0")
        .kv("u64", 10, &u64::MAX.to_le_bytes())
        .kv("i64", 11, &(-4i64).to_le_bytes())
        .kv("f64", 12, &(-1.5e-7f64).to_le_bytes())
}

fn values(d: &mut Dir) {
    d.add("scalars", scalars());
    let mut f = File::new();
    for (i, n) in [0i64, 1, -1, 127, 128, 255, 256, 32767, 32768, 65535, 65536, 2147483647, 2147483648, 4294967295, 4294967296, i64::MAX, i64::MIN].iter().enumerate() {
        for (ty, len) in [(0, 1), (1, 1), (2, 2), (3, 2), (4, 4), (5, 4), (7, 1), (10, 8), (11, 8)] {
            f = f.kv(&format!("{i}.{ty}"), ty, &n.to_le_bytes()[..len]);
        }
    }
    d.add("integers", f);

    let mut f = File::new();
    let mut floats = vec![0.0, 1.0, 0.1, 0.3, 1.0 / 3.0, 123456.789, 1234567890123456.0, 12345678901234567.0, 123456789012345678.0, 1e15, 1e16, 1e17, 1.5e16, 9007199254740993.0, 1e-4, 1.5e-4, 1e-5, 1.5e-5, 5e-324, f64::MIN_POSITIVE, f64::MAX, f32::MAX as f64, f32::MIN_POSITIVE as f64, 1e-45, f64::INFINITY, f64::NAN];
    floats.extend((-40..40).map(|e| 10f64.powi(e)));
    floats.extend((-40..40).map(|e| 1.2345678901234567 * 10f64.powi(e)));
    for (i, x) in floats.into_iter().enumerate() {
        for x in [x, -x] {
            f = f.kv(&format!("{i}.f64"), 12, &x.to_le_bytes()).kv(&format!("{i}.f32"), 6, &(x as f32).to_le_bytes());
        }
    }
    d.add("floats", f.kv("nan with bits", 6, &0x7fa1_2345u32.to_le_bytes()).kv("nan64 with bits", 12, &0xfff1_2345_6789_abcdu64.to_le_bytes()));

    let mut f = File::new();
    let texts: [&[u8]; 12] = [b"", b"\xff", b"a\xc3", b"\xe2\x82", b"\xf0\x9f\x98", b"\xed\xa0\x80", b"\xc0\x80", b"\xf4\x90\x80\x80", b"\x80\x80ok\xf0\x9f\x98\x80", b"\r\n\t", b"\xef\xbb\xbfbom", "日本語".as_bytes()];
    for t in texts {
        f = f.kv("text", STR, &string(t));
        f.kv.push([&string(t)[..], &7u32.to_le_bytes(), &[2]].concat());
    }
    for n in [79, 80, 81] {
        f = f.str(&"k".repeat(n - 28), &"ä\n".repeat(n)).str("one line", &"é".repeat(n)).str("ascii", &"x".repeat(n));
    }
    d.add("texts", f.str("grüße", "a key of another width"));

    let mut f = File::new();
    for (ty, len) in [(0, 1), (1, 1), (2, 2), (3, 2), (4, 4), (5, 4), (6, 4), (7, 1), (10, 8), (11, 8), (12, 8)] {
        for n in [0u8, 1, 5, 6, 7, 20] {
            let items: Vec<u8> = (0..n * len).map(|i| i.wrapping_mul(37)).collect();
            f = f.kv(&format!("{ty} x {n}"), ARR, &array(ty, n as u64, &items));
        }
    }
    let words = [&string(b"one")[..], &string(b"t\xffo"), &string(b"")].concat();
    f = f.kv("words", ARR, &array(STR, 3, &words)).kv("no words", ARR, &array(STR, 0, &[]));
    f = f.kv("unknown but empty", ARR, &array(77, 0, &[]));
    let two = [array(STR, 3, &words), array(0, 2, &[7, 8])].concat();
    let three = [array(ARR, 2, &two), array(ARR, 0, &[]), array(99, 0, &[])].concat();
    d.add("arrays", f.kv("two levels", ARR, &array(ARR, 2, &two)).kv("three levels", ARR, &array(ARR, 3, &three)));

    d.add("four levels", File::new().kv("a", ARR, &array(ARR, 1, &array(ARR, 1, &array(ARR, 1, &array(0, 1, &[1]))))));
    d.add("unknown type", File::new().kv("a", 13, &[0; 16]));
    d.add("unknown element type", File::new().kv("a", ARR, &array(13, 1, &[0; 16])));
    d.add("array limit", File::new().kv("a", ARR, &array(0, 16_000_001, &[0; 16])));
    d.add("array below limit", File::new().kv("a", ARR, &array(0, 16_000_000, &[0; 16])));
    d.add("array of the largest count", File::new().kv("a", ARR, &array(12, u64::MAX, &[0; 16])));
    for len in [8 << 20, (8 << 20) + 1, u64::MAX] {
        d.add(&format!("string of {len}"), File::new().kv("a", STR, &[&len.to_le_bytes()[..], b"short"].concat()));
    }
    d.add("string at the limit", File::new().str("a", &"x".repeat(8 << 20)));
    d.add("array cut inside a string", File::new().kv("a", ARR, &array(STR, 2, &[&string(b"one")[..], &string(b"two")[..9]].concat())));
    d.add("array cut inside a number", File::new().kv("a", ARR, &array(12, 3, &[0; 21])));
    d.add("array without a string", File::new().kv("a", ARR, &array(STR, 2, &string(b"one"))));
}

fn headers(d: &mut Dir) {
    d.put("empty.gguf", b"");
    d.put("magic only.gguf", b"GGUF");
    d.put("short magic.gguf", b"GGU");
    d.put("other file.gguf", b"PK\x03\x04 and more");
    d.put("big endian.gguf", b"FUGG\0\0\0\x03");
    for version in [0, 1, 2, 3, 4, 3 << 24] {
        d.add(&format!("version {version}"), File { version, ..scalars() });
    }
    for (name, tensors, kv) in [("a million tensors", 1_000_000, 0), ("too many tensors", 1_000_001, 0), ("too many keys", 0, 100_001), ("many keys", 0, 100_000), ("largest counts", u64::MAX, u64::MAX)] {
        d.put(&format!("{name}.gguf"), &[File::new().header(tensors, kv), vec![0; 16]].concat());
    }
    d.add("same key", File::new().u32("a", 1).u32("a", 2).str("general.alignment", "x").u32("general.alignment", 7));

    let aligned = |ty: u32, value: &[u8], offset: u64| File::new().kv("general.alignment", ty, value).tensor("t", &[4], 0, offset).data(4096);
    for n in [0u32, 1, 2, 8, 48, 64, 1 << 20, 1 << 21, u32::MAX] {
        d.add(&format!("alignment {n}"), aligned(U32, &n.to_le_bytes(), 0));
        d.add(&format!("alignment {n} and offset 64"), aligned(U32, &n.to_le_bytes(), 64));
    }
    d.add("alignment u8", aligned(0, &[64], 64));
    d.add("alignment bool", aligned(7, &[9], 1));
    d.add("alignment below zero", aligned(5, &(-64i32).to_le_bytes(), 32));
    d.add("alignment f32", aligned(6, &64f32.to_le_bytes(), 32));
    d.add("alignment text", aligned(STR, &string(b"64"), 32));
    d.add("alignment 2^63", aligned(10, &(1u64 << 63).to_le_bytes(), 0));
}

fn tensors(d: &mut Dir) {
    let mut all = File::new();
    let mut offset = 0;
    for (id, name, block, size) in TYPES {
        all = all.tensor(&format!("blk.{id}.{name}"), &[*block * 2, 3], *id, offset);
        offset += (size * 6).next_multiple_of(32);
        d.add(&format!("types/{name}"), File::new().tensor("t", &[*block, 2, 3, 4], *id, 0).data(*size as usize * 24));
        d.add(&format!("types/{name} half a block"), File::new().tensor("t", &[*block + 1], *id, 0));
    }
    d.add("types/all", all.clone().data(offset as usize));
    d.add("types/all without the end", all.data(offset as usize - 33));
    for id in (0..50).chain([u32::MAX]) {
        d.add(&format!("types/number {id}"), File::new().tensor("t", &[256], id, 0).data(4096));
    }

    let one = |name: &str, dims: &[u64], offset: u64| File::new().tensor(name, dims, 0, offset).data(128);
    d.add("tensor without a name", one("", &[4], 0));
    d.add("tensor with a long name", one(&"n".repeat(256), &[4], 0));
    d.add("tensor with a too long name", one(&"n".repeat(257), &[4], 0));
    for (name, bytes) in [("86 bad bytes", vec![0xff; 86]), ("85 bad bytes", vec![0xff; 85])] {
        let mut f = File::new().data(128);
        f.tensors.push(tensor(&bytes, &[4], 0, 0));
        d.add(&format!("tensor name of {name}"), f);
    }
    for n in [0, 1, 4, 5] {
        d.add(&format!("tensor with {n} dimensions"), one("t", &vec![2; n], 0));
    }
    d.add("tensor with a zero", one("t", &[4, 0], 0));
    d.add("tensor with too many elements", one("t", &[1 << 32, 1 << 32], 0));
    d.add("tensor with too many bytes", one("t", &[1 << 62], 0));
    d.add("tensor with 2^61 elements", one("t", &[1 << 61], 0));
    d.add("tensor with the last offset", one("t", &[4], u64::MAX - 31));
    d.add("tensor at 2^63", one("t", &[4], 1 << 63));
    d.add("tensor off its place", one("t", &[4], 33));
    d.add("tensor up to the end", one("t", &[32], 0));
    d.add("tensor past the end", one("t", &[33], 0));
    d.add("data not there", File::new().tensor("t", &[4], 0, 0));

    let two = |a: (u64, u64), b: (u64, u64)| File::new().tensor("b", &[a.1], 24, a.0).tensor("a", &[b.1], 24, b.0).data(128);
    d.add("two next to each other", two((32, 32), (0, 32)));
    d.add("two overlap", two((32, 32), (0, 33)));
    d.add("two at the same place", two((0, 32), (0, 32)));
    d.add("two at the same place, one shorter", two((0, 32), (0, 1)));
    d.add("overlap past the end", two((0, 1 << 40), (1 << 39, 1)));
    // The elements of these add up to more than 64 bits, but their bytes do not.
    d.add("sums overflow", File::new().tensor("a", &[1 << 63], 19, 0).tensor("b", &[1 << 63], 19, 1 << 62));

    let mut f = File::new().str("general.architecture", "qwen4exp");
    for (i, name) in ["blk.0.a", "blk.1.a", "blk.10.a", "blk.x.a", "blk.1", "blk..a", "blk.1.a.b", "output", "a.1.b", "blk.²0.a"].iter().enumerate() {
        let (ty, dims) = [(0, [8, 1 + i as u64]), (1, [16, 2]), (3, [32, 1])][i % 3];
        f = f.tensor(name, &dims, ty, i as u64 * 512);
    }
    d.add("layers", f.data(5120));
}

fn splits(d: &mut Dir) {
    let part = |n: u64| File::new().str("general.architecture", "qwen4exp").kv("split.count", 2, &3u16.to_le_bytes()).tensor(&format!("blk.{n}.t"), &[8], 0, 0).data(32);
    for n in 1..=3 {
        d.add(&format!("split/all-{n:05}-of-00003"), part(n));
    }
    d.add("split/hole-00001-of-00003", part(1));
    d.add("split/hole-00003-of-00003", part(3));
    d.list("split/hole-00002-of-00003.gguf");
    d.list("split/gone-00002-of-00003.gguf");
    d.list("split/gone.gguf");
    d.list("gone/gone.gguf");

    // An unfinished download, whole or cut.
    d.add("split/download-00001-of-00002", part(1));
    d.put("split/download-00002-of-00002.gguf.part", &part(2).bytes()[..150]);
    d.add("split/late-00001-of-00002", part(1));
    let cut = part(2).data(0);
    d.put("split/late-00002-of-00002.gguf.part", &cut.bytes());
    d.put("split/single.gguf.part", &part(1).bytes());
    d.list("split/single.gguf");
    d.add("split/both", part(1));
    d.put("split/both.gguf.part", b"not used");

    // The first problem counts.
    d.add("split/bad-00001-of-00002", cut);
    d.put("split/bad-00002-of-00002.gguf", b"no model");
    d.add("split/renamed", part(1));
    d.add("split/one-00001-of-00001", part(1));

    for name in ["zero-00001-of-00000", "plus-+0001-of-+0002", "plus-+0002-of-+0002", "plus-00001-of-00002", "short-0001-of-00002", "short-00001-of-0002", "-00001-of-00001", "00001-of-00001", "0001-of-00001", "word-0000x-of-00001", "word-00001-of-0000x", "minus--0001-of-00001", "twice-00001-of-00002-00001-of-00001", "ünï-00001-of-00001", "x€0001-of-00001"] {
        d.add(&format!("split/{name}"), part(1).kv("split.count", 2, &[1, 0]));
    }
    d.add("split/tail-00001-of-00001 and more", part(1));
}

/// Returns numbers below the given one, the same on every run.
fn random() -> impl FnMut(usize) -> usize {
    let mut state = 1u64;
    move |below| {
        state = state.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        (state >> 33) as usize % below
    }
}

/// Cuts small valid files at every byte and changes their bytes.
fn mutations(d: &mut Dir) {
    let arrays = File::new()
        .u32("general.alignment", 64)
        .kv("words", ARR, &array(STR, 2, &[string("ä".as_bytes()), string(b"b")].concat()))
        .kv("nested", ARR, &array(ARR, 2, &[array(2, 2, &[1, 2, 3, 4]), array(7, 1, &[1])].concat()))
        .tensor("a", &[32, 2], 8, 0)
        .tensor("b", &[4], 0, 128)
        .data(192);
    let tensors = File::new().tensor("blk.0.x", &[256], 14, 0).tensor("blk.1.x", &[32, 1, 2], 2, 224).tensor("y", &[2, 2, 2, 2], 1, 288).data(320);
    let mut next = random();
    for (name, file) in [("scalars", scalars()), ("arrays", arrays), ("tensors", tensors)] {
        let good = file.bytes();
        for len in 0..good.len() {
            d.put(&format!("damaged/{name} cut at {len}"), &good[..len]);
        }
        let header = file.header(0, 0).len();
        for at in 0..header {
            for (how, byte) in [("+1", good[at].wrapping_add(1)), ("^80", good[at] ^ 0x80), ("=0", 0), ("=ff", 0xff)] {
                let mut bad = good.clone();
                bad[at] = byte;
                d.put(&format!("damaged/{name} byte {at} {how}"), &bad);
            }
        }
        for i in 0..500 {
            let mut bad = good.clone();
            for _ in 0..2 + next(4) {
                bad[next(header)] = next(256) as u8;
            }
            d.put(&format!("damaged/{name} random {i}"), &bad);
        }
    }
}

/// A vocabulary with only a few tokens.
struct Vocabulary {
    model: &'static str,
    tokens: Vec<(String, i32)>,
    merges: Vec<&'static str>,
}

impl Vocabulary {
    /// The file without the end token.
    fn open_end(&self) -> File {
        let names: Vec<&str> = self.tokens.iter().map(|t| t.0.as_str()).collect();
        let types: Vec<u8> = self.tokens.iter().flat_map(|t| t.1.to_le_bytes()).collect();
        let mut f = File::new().str("tokenizer.ggml.model", self.model).str("tokenizer.ggml.pre", "qwen2").strings("tokenizer.ggml.tokens", &names);
        f = f.kv("tokenizer.ggml.token_type", ARR, &array(5, self.tokens.len() as u64, &types));
        if !self.merges.is_empty() {
            f = f.strings("tokenizer.ggml.merges", &self.merges);
        }
        f
    }
    fn file(&self) -> File {
        self.open_end().u32("tokenizer.ggml.eos_token_id", 7).strings("texts", SHORT).ids("ids", &[&[0, 1, 2, 300, 3], &[u32::MAX, 5, 6, 7, 8, 9]])
    }
    fn with(&self, more: &[(&str, i32)]) -> Vocabulary {
        let mut tokens = self.tokens.clone();
        tokens.extend(more.iter().map(|(s, ty)| (s.to_string(), *ty)));
        Vocabulary { model: self.model, tokens, merges: self.merges.clone() }
    }
}

/// The texts for small vocabularies.
const SHORT: &[&str] = &["the theme, the end: then he", "aaaa aaaaa ab abc abcd ba", "Käse 日本 😀\0\u{ad}\u{144}", "\n\n a\n b  c\n", "<think>the</think><|x|>｜DSML｜", "A\u{f}ä a▁b"];

impl File {
    fn strings(self, key: &str, items: &[&str]) -> File {
        let bytes: Vec<u8> = items.iter().flat_map(|s| string(s.as_bytes())).collect();
        self.kv(key, ARR, &array(STR, items.len() as u64, &bytes))
    }
    fn ids(self, key: &str, items: &[&[u32]]) -> File {
        let inner = |ids: &&[u32]| array(U32, ids.len() as u64, &ids.iter().flat_map(|id| id.to_le_bytes()).collect::<Vec<u8>>());
        self.kv(key, ARR, &array(ARR, items.len() as u64, &items.iter().flat_map(inner).collect::<Vec<u8>>()))
    }
    /// Replaces the value of `key`, or removes it.
    fn change(mut self, key: &str, value: Option<(u32, &[u8])>) -> File {
        let start = string(key.as_bytes());
        self.kv.retain(|kv| !kv.starts_with(&start));
        match value {
            Some((ty, value)) => self.kv(key, ty, value),
            None => self,
        }
    }
}

/// Texts for the vocabularies of real models, and small vocabularies with their own texts.
fn vocabularies(d: &mut Dir) {
    let mut next = random();
    let mut texts: Vec<String> = TEXTS.iter().map(|t| t.to_string()).collect();
    for _ in 0..2000 {
        let parts = 1 + next(24);
        texts.push((0..parts).map(|_| PARTS[next(PARTS.len())]).collect());
    }
    // More than 4096 bytes without a place to split. The character at byte 4095 has three bytes.
    texts.push("a".repeat(4095) + "日本語" + &"xyz".repeat(300));
    texts.push((0..5000).map(|_| (b'a' + next(26) as u8) as char).collect());
    texts.push(TEXTS.concat().replace('\n', ""));
    let ids: Vec<Vec<u32>> = (0..500).map(|_| (0..1 + next(30)).map(|_| if next(3) == 0 { next(300_000) as u32 } else { next(600) as u32 }).collect()).collect();
    let texts: Vec<&str> = texts.iter().map(String::as_str).collect();
    let ids: Vec<&[u32]> = ids.iter().map(Vec::as_slice).collect();
    fs::write(d.path.join("texts.gguf"), File::new().strings("texts", &texts).ids("ids", &ids).bytes()).unwrap();

    // The tokens of single bytes, written as in the files of models.
    let mut other = 255;
    let bytes = (0..=255u8).map(|b| {
        let own = matches!(b, b'!'..=b'~' | 0xa1..=0xac | 0xae..=0xff);
        other += !own as u32;
        (char::from_u32(if own { b as u32 } else { other }).unwrap().to_string(), 1)
    });
    let words = ["th", "he", "the", "Ġthe", "aa", "aaa", "ab", "bc", "abcd", "ĠĠ", "ĊĊ", "KÃ¤"].map(|s| (s.to_string(), 1));
    let gpt2 = Vocabulary { model: "gpt2", tokens: bytes.chain(words).collect(), merges: vec!["t h"] };
    let marks: [(&str, i32); 4] = [("<think>", 4), ("</think>", 4), ("｜DSML｜", 4), ("<|x|>", 3)];

    let hex = ["<0x0A>", "<0x41>", "<0xE4>", "<0xe6>", "<0x+F>", "<0x0061>", "<0x100>", "<0x>", "<0x+>", "<0x-1>", "<0xG1>", "<0x41", "0x41>", "<0x 1>", "<0xä>", "<0x41>"].map(|s| (s.to_string(), 6));
    let letters = ["a", "b", "c", "t", "h", "e", "▁", "th", "he", "the", "▁the", "aa", "aaa", "ab", "a▁b", "a b", "\n", "\n\n", "日", "K"].map(|s| (s.to_string(), 1));
    let merges = vec!["t h", "th e", "▁ the", "h e", "a a", "aa a", "a b", "b c", "ab c", "a b", "c", "", " a", "a ", "ab c d", "a ▁", "a▁ b", "日 本"];
    let gemma = Vocabulary { model: "gemma4", tokens: hex.into_iter().chain(letters).collect(), merges };

    for (name, v) in [("gpt2", &gpt2), ("gemma", &gemma)] {
        let mut add = |what: &str, f: File| d.add(&format!("vocabularies/{name} {what}"), f);
        add("plain", v.file());
        add("with marks", v.with(&marks).file());
        add("other types", v.with(&[("qq", 0), ("a", 2), ("the", 3), ("b", 4), ("<0x42>", 5), ("ww", 6), ("<0x43>", 6), ("<0x44>", 1), ("zz", 99), ("yy", -1)]).file());
        add("same tokens", v.with(&marks).with(&marks).with(&[("the", 1), ("a", 1), ("aaa", 1), ("<think>", 1), ("", 1), ("", 3)]).file());
        add("odd characters", v.with(&[("日本", 1), ("\0", 1), (" ", 1), ("a b", 1), ("\u{ad}", 1), ("Ń", 1), ("ń", 1), ("Ġ\u{144}", 1), ("😀", 1)]).file());
        add("few tokens", Vocabulary { model: v.model, tokens: v.tokens[17..].iter().filter(|t| t.0 != "a").cloned().collect(), merges: v.merges.clone() }.file());
        add("no tokens", Vocabulary { model: v.model, tokens: vec![], merges: vec![] }.file());

        for key in ["model", "pre", "tokens", "token_type", "merges", "eos_token_id"] {
            let key = &format!("tokenizer.ggml.{key}");
            let numbers = array(U32, 3, &[1, 0, 0, 0, 3, 0, 0, 0, 6, 0, 0, 0]);
            let strings = array(STR, 2, &[string(b"t h"), string(b"\xff")].concat());
            let nested = array(ARR, 1, &numbers);
            let floats = array(6, 1, &3f32.to_le_bytes());
            let values: [(&str, u32, &[u8]); 9] = [("a number", U32, &[9, 0, 0, 0]), ("below zero", 5, &[0xfe, 0xff, 0xff, 0xff]), ("large", 10, &[5, 0, 0, 0, 1, 0, 0, 0]), ("true", 7, &[1]), ("a text", STR, &string(b"a \"b\"\n")), ("numbers", ARR, &numbers), ("strings", ARR, &strings), ("arrays", ARR, &nested), ("floats", ARR, &floats)];
            add(&format!("without {key}"), v.file().change(key, None));
            for (what, ty, value) in values {
                add(&format!("with {what} as {key}"), v.file().change(key, Some((ty, value))));
            }
        }
        for pre in ["qwen4", "qwen35", "lfm2", "llama-bpe", "llama3", "smaug-bpe", "glm4", "gpt-4o", "o200k", "joyai-llm", "", "Qwen2", "default"] {
            add(&format!("rule {pre}"), v.file().change("tokenizer.ggml.pre", Some((STR, &string(pre.as_bytes())))));
        }
        add("many types", v.file().change("tokenizer.ggml.token_type", Some((ARR, &array(0, 600, &[3; 600])))));
        let mut bad = v.file();
        let last = bad.kv[2].len() - 1;
        bad.kv[2][last] = 0xff;
        add("bad bytes", bad);

        let good = v.with(&marks).file().bytes();
        for i in 0..300 {
            let mut bad = good.clone();
            for _ in 0..1 + next(6) {
                bad[next(good.len())] = next(256) as u8;
            }
            d.put(&format!("vocabularies/{name} random {i}.gguf"), &bad);
        }
    }
    for model in ["llama", "Gemma4", "", "gpt2 "] {
        d.add(&format!("vocabularies/model {model}"), gpt2.file().change("tokenizer.ggml.model", Some((STR, &string(model.as_bytes())))));
    }
}
