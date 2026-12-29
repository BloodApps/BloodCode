use crate::{iq1grid::IQ1_PACKED, iqgrid::*, NOTE};
use std::fmt::Write;

pub fn file() -> String {
    let mut s = NOTE.to_string();
    let wide: [(&str, &[u64]); 3] = [("IQ2XXS_GRID", &IQ2XXS_GRID), ("IQ2XS_GRID", &IQ2XS_GRID), ("IQ2S_GRID", &IQ2S_GRID)];
    for (name, t) in wide {
        table(&mut s, name, "u64", t.iter().map(|v| format!("{v:#018x}")), 6);
    }
    let narrow: [(&str, &[u32]); 2] = [("IQ3XXS_GRID", &IQ3XXS_GRID), ("IQ3S_GRID", &IQ3S_GRID)];
    for (name, t) in narrow {
        table(&mut s, name, "u32", t.iter().map(|v| format!("{v:#010x}")), 10);
    }
    table(&mut s, "IQ1_PACKED", "u16", IQ1_PACKED.iter().map(|v| v.to_string()), 16);
    s
}

fn table(s: &mut String, name: &str, ty: &str, values: impl Iterator<Item = String>, per_line: usize) {
    let values: Vec<String> = values.collect();
    write!(s, "\npub const {name}: [{ty}; {}] = [\n", values.len()).unwrap();
    for line in values.chunks(per_line) {
        writeln!(s, "    {},", line.join(", ")).unwrap();
    }
    s.push_str("]\n");
}
