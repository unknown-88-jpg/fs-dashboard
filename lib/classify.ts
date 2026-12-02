// Klasifikasi akun dari kolom "Pos Laporan Keuangan" dan nama akun.
// Dipakai bersama oleh mesin TB (server) dan mesin rentang tanggal (browser), jadi hanya boleh berisi fungsi murni.

export interface AcctLike {
  no: number;
  name: string;
  pos: string;
  rep: "N" | "L"; // Neraca / Laba rugi
}

export const norm = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
export const lead = (a?: AcctLike) => (a ? String(a.no)[0] : "");
const txt = (a: AcctLike) => norm(a.pos + " " + a.name);

export const isCash = (a?: AcctLike) => !!a && norm(a.pos) === "kas dan setara kas";
export const isArA = (a?: AcctLike) => !!a && /^piutang usaha/.test(norm(a.pos));
export const isApA = (a?: AcctLike) => !!a && /^utang usaha/.test(norm(a.pos));
export const isReturn = (a?: AcctLike) => !!a && /^retur/i.test(a.pos);
export const isInventory = (a?: AcctLike) => !!a && norm(a.pos) === "persediaan";
export const isDebtA = (a?: AcctLike) => !!a && a.rep === "N" && lead(a) === "2" && /pinjaman/.test(norm(a.pos));

export const isDep = (a?: AcctLike) => !!a && a.rep === "L" && /penyusutan|amortisasi/.test(txt(a));
export const isInt = (a?: AcctLike) => !!a && a.rep === "L" && norm(a.pos) === "beban keuangan";
export const isPay = (a?: AcctLike) =>
  !!a && a.rep === "L" && ["5", "6"].includes(lead(a)) && /beban karyawan|tenaga kerja langsung/.test(norm(a.pos));
export const isTaxPre = (a?: AcctLike) => !!a && a.rep === "N" && lead(a) === "1" && norm(a.pos) === "pajak dibayar dimuka";
export const isTaxPayA = (a?: AcctLike) => !!a && a.rep === "N" && lead(a) === "2" && norm(a.pos) === "utang pajak";
export const isRelRec = (a?: AcctLike) => !!a && a.rep === "N" && lead(a) === "1" && /pihak berelasi/.test(norm(a.pos));
export const isRelPay = (a?: AcctLike) => !!a && a.rep === "N" && lead(a) === "2" && /pihak berelasi/.test(norm(a.pos));
export const isIcName = (a?: AcctLike) => !!a && /antar perusahaan|\(ic\)/.test(norm(a.name));
export const isIcRev = (a?: AcctLike) => !!a && a.rep === "L" && lead(a) === "4" && isIcName(a);
export const isIcCost = (a?: AcctLike) => !!a && a.rep === "L" && ["5", "6"].includes(lead(a)) && isIcName(a);
/** Akun lawan (kontra) aset, mis. akumulasi penyusutan; wajar bersaldo kredit. */
export const isContra = (a?: AcctLike) => !!a && /^akum|akumulasi|cadangan kerugian|penyisihan/.test(norm(a.name));

export function isInvestingLabel(l: string) {
  return /^(perolehan aset|penempatan|piutang jangka panjang)/i.test(l);
}
export function isFinancingLabel(l: string) {
  return /(pinjaman|liabilitas sewa|pemegang saham|setoran modal|dividen|ekuitas)/i.test(l);
}
