const SUPABASE_URL = "https://oghwpbdwszzmzahubzdb.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_n-ZSZIV0X583sTuy7zDqkw_hwCCaRev";
const BUCKET = "selfie-absensi", CS_WA_NUMBER = "6287870967674";
const STORAGE_KOREKSI_KEY = "abs_koreksi_admin_v1";
const KUOTA_CUTI_AWAL = 12, UANG_MAKAN_HARIAN = 35000;
const BULAN_MULAI_DROPDOWN = "2026-12", BULAN_AKHIR_DROPDOWN = "2027-12";
const CAPSUP_CABANG = { "MMBC-BGR": "MMBC BOGOR", "MMBC-PDG": "MMBC PADANG", "SKJ": "SKJ-MALAYSIA" };
const PREFIX_CABANG = { "MMBC-BGR": ["MMBC"], "MMBC-PDG": ["PDG"], "SKJ": ["SKJ"] };
const HARI_ID = ["Min","Sen","Sel","Rab","Kam","Jum","Sab"];
const BULAN_ID = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
const hGet = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` };
const hPost = { ...hGet, "Content-Type": "application/json" };

const ADMIN_MENU_META = {
  Jaringan: {
    title: "Jaringan & IP",
    desc: "Menu ini mengatur mode akses jaringan cabang (Kunci IP Kantor atau Mode Publik), memperbarui IP publik Wi-Fi aktif secara cepat, serta menambah, menonaktifkan, atau menghapus daftar Wi-Fi cabang."
  },
  Jadwal: {
    title: "Jadwal Bulanan",
    desc: "Menu ini digunakan untuk mengatur dan mengisi jadwal shift bulanan staf per cabang (seperti S1, S2, M, Off, Cuti, T, TLT), lengkap dengan mode klik sel maupun kuas blok tanggal."
  },
  Rekap: {
    title: "Rekap & Jam Kerja",
    desc: "Menu ini menampilkan rekap kehadiran bulanan per staf (hadir, telat, TAP, uang makan/jam kerja) serta rincian absensi masuk & pulang harian beserta koreksi admin dan export Excel."
  },
  Akses: {
    title: "Reset Password",
    desc: "Menu ini digunakan untuk mengatur atau mereset username dan password login masing-masing cabang yang tersimpan di database app_users."
  },
  Qr: {
    title: "QR Code Cabang",
    desc: "Menu ini menampilkan daftar QR Code masing-masing staf aktif per cabang untuk ditampilkan atau dicetak sebagai media scan absensi."
  }
};

const PDG_SHIFT_S1_NAMES = ["retna susanti", "desi murniati", "sesti hafiza"];
const PDG_SHIFT_S2_NAMES = ["bobby a", "m akin", "gustrinaldi"];

const BGR_GROUP_END_NAMES = [
  "ratna jumillah",
  "m fadhil",
  "maya w",
  "abdul rohman",
  "m yasin a",
  "a rifai al hapid",
  "syafrudin idris"
];

let cabang="", labelCabang="", pendingCabang=null, qrKode="", namaStafAktif="", ipPublik="", blobFoto=null, scanner=null, scanning=false, isAdmin=false;
let adminSession=null, selfieStream=null, fotoSudahDiambil=false, audioCtx=null;
let mapCabang={}, daftarWifi=[], gridAdminCache={branch:"MMBC-BGR",ym:"",days:31,staff:[],map:{},telat:{}}, editTarget=null;
let backupJadwalBulan=null, isSavingGrid=false;
let kuasAktif = "";
let isDraggingKuas = false, pendingPaintMap = {};
let rekapBulanCache={cabang:"MMBC-BGR",ym:"",labelBln:"",isSkj:false,tarif:0,staffSummary:[],absenRows:[]};
let lastAnnouncementJenis = "masuk";

const $ = id => document.getElementById(id);
const tglWib = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const setBox = (id, msg, cls="") => { const el=$(id); if(el){ el.style.display="block"; el.className="box "+cls; el.textContent=msg; } };
const rp = n => "Rp " + Number(n || 0).toLocaleString("id-ID");
const escAttr = s => String(s??"").replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/'/g,"&#39;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const escExcel = v => String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const api = (path, opt={}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: opt.body ? hPost : hGet, ...opt });
const isSkjCode = code => String(code || cabang || "").toUpperCase() === "SKJ";
const getLokasiAktif = () => ($("lokasiSelect")?.value || (isSkjCode(cabang) ? "Kedai" : "Kantor")).trim();
const normCode = v => String(v || "").trim().toUpperCase();
const normStaffId = v => String(v || "").trim().toLowerCase();
const normDate = v => String(v || "").slice(0, 10);
const ambilFotoRow = row => row?.foto_selfie || row?.foto_url || row?.selfie_url || row?.photo_url || row?.selfie || row?.foto || "";
const normNamaStaf = n => String(n || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function isAkhirGrupJadwal(staffObj, idx, totalStaff, bCode) {
  if (idx + 1 >= totalStaff) return false;
  const up = String(bCode || "").toUpperCase();
  if (up === "MMBC-PDG") {
    return (idx + 1) % 3 === 0;
  }
  if (up === "MMBC-BGR") {
    const namaNorm = normNamaStaf(staffObj?.full_name || staffObj?.staff_code || "");
    return BGR_GROUP_END_NAMES.some(target => namaNorm === target || namaNorm.startsWith(target + " "));
  }
  return (idx + 1) % 4 === 0;
}

function toYmd(val) {
  if (!val) return "";
  const s = String(val).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const dt = new Date(s);
  if (!isNaN(dt.getTime())) {
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  }
  return s.slice(0, 10);
}

function tentukanShiftDefaultPdg(staffObj, staffIndex0) {
  const namaNorm = String(staffObj?.full_name || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (PDG_SHIFT_S2_NAMES.some(n => namaNorm === n || namaNorm.startsWith(n + " "))) return "S2";
  if (PDG_SHIFT_S1_NAMES.some(n => namaNorm === n || namaNorm.startsWith(n + " "))) return "S1";
  return (staffIndex0 % 2 === 1) ? "S2" : "S1";
}

function getPeriodeOktober(ymStr) {
  const [y, m] = String(ymStr || BULAN_MULAI_DROPDOWN).split("-").map(Number);
  const startYear = m >= 10 ? y : (y - 1);
  return { startYear, startDate: `${startYear}-10-01` };
}

function isHadirSahRow(jamMasuk, statusLabel = "", statusMode = "asli") {
  if (!jamMasuk) return false;
  const st = String(statusLabel || "").trim().toLowerCase();
  const nonHadir = ["tidak hadir", "alpha", "alpa", "cuti", "off", "libur", "izin", "sakit"];
  if (nonHadir.some(k => st === k || st.startsWith(k + " ") || st.includes("tidak hadir"))) return false;
  return statusMode === "hadir" || Boolean(jamMasuk);
}

async function bacaJsonAman(res, fallbackMsg="Respons server tidak valid.") {
  const txt = await res.text();
  if (!txt) return res.ok ? {} : { ok: false, pesan: `${fallbackMsg} (HTTP ${res.status})` };
  try { return JSON.parse(txt); } catch { return { ok: false, pesan: `${fallbackMsg} (HTTP ${res.status})` }; }
}

async function panggilRpcPublik(fnName, payload={}) {
  try {
    const res = await api(`rpc/${fnName}`, { method: "POST", body: JSON.stringify(payload) });
    const data = await bacaJsonAman(res, `Gagal memanggil ${fnName}`);
    if (!res.ok) {
      return { ...(typeof data === "object" && data ? data : {}), status: false, ok: false, pesan: data?.message || data?.pesan || `Gagal memanggil ${fnName} (HTTP ${res.status}).` };
    }
    return data;
  } catch {
    return { status: false, ok: false, pesan: "Gagal terhubung ke server Supabase." };
  }
}

function isSafeUrl(url) {
  try {
    const parsed = new URL(String(url || ""), window.location.origin);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch { return false; }
}

function muatSesiAdminMemori() {
  try {
    const obj = JSON.parse(sessionStorage.getItem("adm_sess_v1") || "null");
    return (obj?.username && obj?.password) ? obj : null;
  } catch { return null; }
}
function simpanSesiAdminMemori(username, password) {
  adminSession = { username, password };
  try { sessionStorage.setItem("adm_sess_v1", JSON.stringify(adminSession)); } catch {}
}
function hapusSesiAdminMemori() {
  adminSession = null;
  try { sessionStorage.removeItem("adm_sess_v1"); } catch {}
}
async function rpcAdmin(fnName, payload={}) {
  const sess = adminSession || muatSesiAdminMemori();
  if (!sess?.username || !sess?.password) return { ok: false, pesan: "Sesi admin tidak ditemukan. Silakan login ulang." };
  try {
    const res = await api(`rpc/${fnName}`, {
      method: "POST",
      body: JSON.stringify({ p_admin_username: sess.username, p_admin_password: sess.password, ...payload })
    });
    const data = await bacaJsonAman(res, `Gagal memanggil RPC ${fnName}`);
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) { isAdmin = false; hapusSesiAdminMemori(); }
      return { ok: false, pesan: data?.message || data?.pesan || `Gagal memanggil RPC ${fnName} (HTTP ${res.status}).` };
    }
    if (typeof data === "object" && data !== null && data.ok === false) {
      return { ok: false, pesan: data.pesan || data.message || `Aksi ${fnName} gagal.` };
    }
    return data;
  } catch {
    return { ok: false, pesan: "Kesalahan jaringan saat memanggil RPC admin." };
  }
}

function siapkanOpsiLokasiCabang(code) {
  const sel = $("lokasiSelect"); if (!sel) return;
  const opsi = isSkjCode(code) ? ["Kedai", "Lapangan"] : ["Kantor", "Lapangan"];
  sel.innerHTML = opsi.map(v => `<option value="${escAttr(v)}">${escAttr(v)}</option>`).join("");
  sel.value = opsi[0];
}

const namaBulanYm = ym => {
  const [y, m] = String(ym || BULAN_MULAI_DROPDOWN).split("-").map(Number);
  return (!y || !m || !BULAN_ID[m - 1]) ? (ym || "-") : `${BULAN_ID[m - 1]} ${y}`;
};

function isiSelectBulan(selectId, targetYm = "") {
  const sel = $(selectId); if (!sel) return;
  const [yStart, mStart] = BULAN_MULAI_DROPDOWN.split("-").map(Number);
  const [yEnd, mEnd] = BULAN_AKHIR_DROPDOWN.split("-").map(Number);
  const list = [];
  let y = yStart, m = mStart;
  while (y < yEnd || (y === yEnd && m <= mEnd)) {
    list.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  const preferred = targetYm || sel.value || BULAN_MULAI_DROPDOWN;
  sel.innerHTML = list.map(ym => `<option value="${escAttr(ym)}">${escAttr(namaBulanYm(ym))}</option>`).join("");
  sel.value = list.includes(preferred) ? preferred : BULAN_MULAI_DROPDOWN;
}

function siapkanSemuaDropdownBulan(targetYm = BULAN_MULAI_DROPDOWN) {
  ["fBulanSelect", "blnAdminSelect", "blnStafSelect"].forEach(id => isiSelectBulan(id, targetYm));
}

function togglePassVisibility(inputId, btnEl) {
  const inp = $(inputId); if (!inp) return;
  const hidden = inp.type === "password";
  inp.type = hidden ? "text" : "password";
  if (btnEl) btnEl.textContent = hidden ? "🙈" : "👁️";
}
function resetPassInputs() {
  ["aksesPassInput","cabPass","inPass"].forEach(id => { const el=$(id); if(el) el.type="password"; });
  document.querySelectorAll(".pass-eye-btn").forEach(b => { b.textContent="👁️"; });
}

function renderMmbcBadgeSvg(sizeClass="") {
  const cls = ["mmbc-svg-wrap", sizeClass].filter(Boolean).join(" ");
  return `<div class="${cls}"><svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Logo MMBC">
    <circle cx="100" cy="100" r="98" fill="#ffffff" />
    <g fill="#2b3896">
      <circle cx="100" cy="36" r="10.5"/><circle cx="100" cy="60" r="8.2"/><circle cx="100" cy="78" r="5.6"/>
      <circle cx="52" cy="56" r="9.6"/><circle cx="67" cy="73" r="7.4"/><circle cx="80" cy="87" r="5.2"/>
      <circle cx="148" cy="56" r="9.6"/><circle cx="133" cy="73" r="7.4"/><circle cx="120" cy="87" r="5.2"/>
      <circle cx="30" cy="144" r="9.2"/><circle cx="48" cy="144" r="7.2"/><circle cx="62" cy="144" r="5.2"/>
      <circle cx="170" cy="144" r="9.2"/><circle cx="152" cy="144" r="7.2"/><circle cx="138" cy="144" r="5.2"/>
    </g>
    <text x="100" y="125" fill="#e11d2a" font-family="Arial Black, Segoe UI, sans-serif" font-size="37" font-weight="900" text-anchor="middle" letter-spacing="1.5">MMBC</text>
  </svg></div>`;
}
function renderSkjBadgeSvg(sizeClass="") {
  const cls = ["skj-svg-wrap", sizeClass].filter(Boolean).join(" ");
  return `<div class="${cls}"><svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Logo SKJ Sri Kumbang Jati">
    <defs>
      <path id="skjArcTop" d="M 34 100 A 66 66 0 0 1 166 100" />
      <path id="skjArcBot" d="M 24 100 A 76 76 0 0 0 176 100" />
    </defs>
    <circle cx="100" cy="100" r="96" fill="#1e293b" stroke="#0f172a" stroke-width="4" />
    <circle cx="100" cy="100" r="85" fill="#facc15" />
    <text fill="#dc2626" font-family="Arial, sans-serif" font-size="16.5" font-weight="900" letter-spacing="1.2">
      <textPath href="#skjArcTop" startOffset="50%" text-anchor="middle">ABSENSI QR</textPath>
    </text>
    <g transform="translate(52,58)" fill="#dc2626" stroke="#dc2626" stroke-linejoin="round">
      <path d="M48 8 C34 22, 16 28, 3 24 C10 33, 21 36, 33 34 L33 56 L63 56 L63 34 C75 36, 86 33, 93 24 C80 28, 62 22, 48 8 Z" />
      <path d="M18 32 C11 38, 5 41, 0 39 C6 45, 13 47, 22 45" fill="none" stroke-width="3.2" />
      <path d="M78 32 C85 38, 91 41, 96 39 C90 45, 83 47, 74 45" fill="none" stroke-width="3.2" />
      <rect x="38" y="38" width="20" height="18" rx="2" fill="#facc15" stroke="none" />
      <rect x="44" y="42" width="8" height="14" fill="#dc2626" stroke="none" />
      <rect x="14" y="40" width="12" height="14" rx="1.5" fill="#facc15" stroke="none" />
      <rect x="70" y="40" width="12" height="14" rx="1.5" fill="#facc15" stroke="none" />
      <rect x="8" y="56" width="80" height="3.5" stroke="none" />
    </g>
    <text x="100" y="133" fill="#dc2626" font-family="Arial, sans-serif" font-size="22" font-weight="900" text-anchor="middle" letter-spacing="1">SKJ</text>
    <text fill="#dc2626" font-family="Arial, sans-serif" font-size="11.2" font-weight="900" letter-spacing="0.8">
      <textPath href="#skjArcBot" startOffset="50%" text-anchor="middle">SRI KUMBANG JATI</textPath>
    </text>
  </svg></div>`;
}
function renderLogoMark(code, sizeClass="") {
  const up = String(code||"").toUpperCase();
  if (up === "SKJ") return renderSkjBadgeSvg(sizeClass);
  if (up === "MMBC-BGR" || up === "MMBC-PDG") return renderMmbcBadgeSvg(sizeClass);
  return `<div class="${["logo-badge",sizeClass].filter(Boolean).join(" ")}"><div class="logo-inner"><span class="logo-main-txt">QR</span><span class="logo-sub-txt">Absensi</span></div></div>`;
}
const renderBranchLogoBadge = code => `<span class="admin-branch-logo">${renderLogoMark(code,"sm")}<span>${escAttr(String(code||"MMBC-BGR").toUpperCase())}</span></span>`;
function mountStaticBranchLogos() {
  if ($("berandaBgrLogoWrap")) $("berandaBgrLogoWrap").innerHTML = renderMmbcBadgeSvg("");
  if ($("berandaSkjLogoWrap")) $("berandaSkjLogoWrap").innerHTML = renderSkjBadgeSvg("");
  if ($("berandaPdgLogoWrap")) $("berandaPdgLogoWrap").innerHTML = renderMmbcBadgeSvg("");
}
function updateCopyrightYear() {
  const el = $("tahunCopyright"), cur = new Date().getFullYear();
  if (el) el.textContent = cur > 2026 ? `2026-${cur}` : "2026";
}
function updateJamBerjalan() {
  const now = new Date();
  const tglStr = now.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "long", year: "numeric" });
  const jamStr = now.toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).replace(/\./g, ":");
  const lengkap = `${tglStr} · ${jamStr} WIB`;
  if ($("jamBerjalan")) $("jamBerjalan").textContent = lengkap;
  if ($("waktuBerandaRealTime")) $("waktuBerandaRealTime").textContent = lengkap;
}

const setTahapScanner = tahap => {
  $("panelScannerCard").style.display = tahap === "scan" ? "block" : "none";
  $("panelSelfieCard").style.display = tahap === "scan" ? "none" : "block";
};

function bunyiChimeBandara() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
    audioCtx ||= new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const notes = [
      { freq: 523.25, start: 0.00, dur: 0.42 },
      { freq: 659.25, start: 0.24, dur: 0.42 },
      { freq: 783.99, start: 0.48, dur: 0.72 }
    ];
    notes.forEach(n => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(n.freq, audioCtx.currentTime + n.start);
      gain.gain.setValueAtTime(0.0001, audioCtx.currentTime + n.start);
      gain.gain.linearRampToValueAtTime(0.16, audioCtx.currentTime + n.start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + n.start + n.dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(audioCtx.currentTime + n.start);
      osc.stop(audioCtx.currentTime + n.start + n.dur + 0.05);
    });
  } catch {}
}

function pilihSuaraPerempuanId() {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (!voices.length) return null;
  const femaleKeywords = ["female", "wanita", "perempuan", "gadis", "damayanti", "siti", "ayu", "putri", "samantha", "zira", "aria", "jenny", "google indonesia"];
  const idVoices = voices.filter(v => String(v.lang || "").toLowerCase().startsWith("id"));
  const pool = idVoices.length ? idVoices : voices;
  const femaleMatch = pool.find(v => femaleKeywords.some(k => String(v.name || "").toLowerCase().includes(k)));
  return femaleMatch || idVoices[0] || voices[0] || null;
}

function ucapkanPengumumanBandara(jenis) {
  const isPulang = jenis === "pulang";
  const kalimat = isPulang
    ? "Absen pulang berhasil. Selamat jalan dan hati-hati!"
    : "Absensi masuk berhasil. Selamat bekerja dan semangat!";

  bunyiChimeBandara();

  if (!("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    setTimeout(() => {
      try {
        const utter = new SpeechSynthesisUtterance(kalimat);
        utter.lang = "id-ID";
        utter.rate = 0.94;
        utter.pitch = 1.18;
        utter.volume = 1.0;
        const voice = pilihSuaraPerempuanId();
        if (voice) utter.voice = voice;
        window.speechSynthesis.speak(utter);
      } catch {}
    }, 720);
  } catch {}
}

if ("speechSynthesis" in window && typeof window.speechSynthesis.addEventListener === "function") {
  window.speechSynthesis.addEventListener("voiceschanged", () => {
    window.speechSynthesis.getVoices();
  });
}

function putarUlangPengumumanBandara() {
  ucapkanPengumumanBandara(lastAnnouncementJenis);
}

function tampilkanNotifSukses(jenis, pesanServer) {
  lastAnnouncementJenis = jenis === "pulang" ? "pulang" : "masuk";
  const isPulang = lastAnnouncementJenis === "pulang";
  if ($("suksesIconRing")) $("suksesIconRing").textContent = isPulang ? "🛫" : "✈️";
  if ($("suksesAnnouncementText")) {
    $("suksesAnnouncementText").textContent = isPulang
      ? "Selamat jalan & hati-hati"
      : "Selamat bekerja & semangat";
  }
  $("suksesCabangLabel").textContent = CAPSUP_CABANG[cabang] || labelCabang || cabang;
  $("suksesJudul").textContent = isPulang ? "Absen Pulang Berhasil!" : "Absensi Masuk Berhasil!";
  $("suksesPesan").textContent = isPulang
    ? (pesanServer || "Selamat jalan dan hati-hati di perjalanan.")
    : (pesanServer || "Selamat bekerja dan semangat menjalankan tugas hari ini.");
  $("suksesMeta").innerHTML = `<div><b>Staf:</b> ${escAttr(namaStafAktif||qrKode)}</div><div><b>Cabang:</b> ${escAttr(labelCabang||cabang)}</div><div><b>Lokasi:</b> ${escAttr(getLokasiAktif())}</div><div><b>Waktu:</b> ${escAttr(new Date().toLocaleString("id-ID",{timeZone:"Asia/Jakarta"}))} WIB</div>`;
  $("modalSuksesAbsen").classList.add("open");
  ucapkanPengumumanBandara(lastAnnouncementJenis);
}
const tutupNotifSukses = () => {
  try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch {}
  $("modalSuksesAbsen").classList.remove("open");
};
const keLogHarianDariNotif = () => { tutupNotifSukses(); tabStaf("Rekap"); };

const fmtJamMenit = val => { if(!val)return"-"; const m=String(val).trim().match(/^(\d{1,2}):(\d{2})/); return m?`${m[1].padStart(2,"0")}:${m[2]}`:String(val); };
const hitungMenitKerja = (masuk, pulang, rehat=0) => {
  if(!masuk||!pulang)return 0;
  const [h1,m1]=String(masuk).split(":").map(Number), [h2,m2]=String(pulang).split(":").map(Number);
  if([h1,m1,h2,m2].some(isNaN))return 0;
  let a=h1*60+m1, b=h2*60+m2; if(b<a)b+=1440;
  return Math.max(0,(b-a)-Math.max(0,Number(rehat)||0));
};
const fmtDurasi = min => { const m=Math.max(0,Math.round(Number(min)||0)); return `${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`; };

const ambilSemuaKoreksi = () => { try { return JSON.parse(localStorage.getItem(STORAGE_KOREKSI_KEY)||"{}")||{}; } catch { return {}; } };
const getKoreksiRow = (code, tgl) => ambilSemuaKoreksi()[`${normCode(code)}_${normDate(tgl)}`] || null;
