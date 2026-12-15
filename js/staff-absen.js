const STAF_MENU_META = {
  Scan: { title: "Scan QR & Selfie Live", desc: "Arahkan kamera ke QR Code staf cabang" },
  Rekap: { title: "Log Absensi Harian", desc: "Catatan kehadiran hari ini" },
  Jadwal: { title: "Jadwal Bulanan Staf", desc: "Shift kerja, libur (OFF), dan cuti" },
  Cuti: { title: "Peraturan Cuti", desc: "Informasi kuota dan ketentuan cuti" }
};

const ATURAN_CUTI_MMBC = [
  "<b>a.</b> Konfirmasi Cuti H-1 sebelum hari pelaksanaan.",
  "<b>b.</b> Cuti urgent/mendesak dapat dikondisikan dengan manajemen.",
  "<b>c.</b> Cuti Libur tanpa komfirmasi , Tidak memotong Cuti (Potong gaji), Batas konfirmasi sebelum jam masuk kerja 06:30 WIB.",
  "<b>d.</b> Jumlah potong Gaji adalah Floret Perhari,Tidak ada kali 2 atau 3 lagi ( Jumlah gaji pokok di bagi Gaji Harian ).",
  "<b>e.</b> Jika Cuti minus di akhir bulan, akan dikenakan pemotongan gaji.",
  "<b>f.</b> Cuti tidak dapat diberikan ke staf lain tidak dapat diperjual belikan.",
  "<b>g.</b> Satu hari maksimal jumlah cuti/libur hanya bisa 5 staff dalam satu kantor (berlaku Senin s/d Jumat).",
  "<b>h.</b> Tidak boleh cuti bersamaan dalam divisi/tim yang sama.",
  "<b>i.</b> Telat lebih dari 5 kali tidak mendapatkan bonus tahunan.",
  "<b>j.</b> Menabung libur maksimal 1 hari dalam satu bulan (kondisi normal).",
  "<b>k.</b> Waktu cuti berlaku dan harus dihabiskan sampai 30 September di tahun berjalan.",
  "<b>l.</b> Jika tidak konsisten, manajemen berhak meninjau ulang kebijakan cuti berikutnya."
];

const ATURAN_CUTI_DEFAULT = [
  "Kuota cuti tahunan dihitung 12 hari per periode kerja berjalan (mulai Oktober).",
  "Pengajuan cuti sebaiknya diajukan jauh hari dan disetujui admin/koordinator cabang agar jadwal shift tetap terpenuhi.",
  "Status <b>CUTI</b> pada jadwal bulanan akan tercatat otomatis pada rekap kehadiran dan sisa kuota cuti."
];

function bukaEditAbsen(staffCode, namaStaf, tanggal, rehatMenit = 0, keterangan = "", statusMode = "tidak_terlambat", branchCode = "") {
  if (!isAdmin) return;
  const bCode = String(branchCode || rekapBulanCache.cabang || "").toUpperCase();
  const allowRehat = bCode === "SKJ";
  editTarget = { staffCode: normCode(staffCode), namaStaf, tanggal: normDate(tanggal), branchCode: bCode, allowRehat };
  $("judulEditAbsen").textContent = `Edit Absen · ${namaStaf || staffCode}`;
  $("infoEditAbsen").textContent = `${CAPSUP_CABANG[bCode] || bCode} · ID: ${staffCode} · Tanggal: ${normDate(tanggal)}`;
  $("editStatusPilihan").value = statusMode || "tidak_terlambat";
  $("wrapEditRehat").style.display = allowRehat ? "block" : "none";
  $("editRehatMenit").value = allowRehat ? Math.max(0, Number(rehatMenit || 0)) : 0;
  $("editKeterangan").value = keterangan || "";
  $("modalEditAbsen").classList.add("open");
  setTimeout(() => $("editKeterangan").focus(), 50);
}
const tutupEditAbsen = () => { editTarget = null; $("modalEditAbsen").classList.remove("open"); };

async function simpanEditAbsenAdmin() {
  if (!isAdmin || !editTarget) return;
  const key = `${editTarget.staffCode}_${editTarget.tanggal}`;
  const all = ambilSemuaKoreksi();
  const prev = all[key] || {};
  const nextRehat = editTarget.allowRehat ? Math.max(0, Number($("editRehatMenit").value) || 0) : Math.max(0, Number(prev.rehat_menit) || 0);
  const nextKet = ($("editKeterangan").value || "").trim();
  const nextStatusMode = $("editStatusPilihan")?.value || "tidak_terlambat";

  const btn = $("btnSimpanKoreksi");
  if (btn) { btn.disabled = true; btn.textContent = "Menyimpan..."; }
  const resRpc = await rpcAdmin("admin_koreksi_absensi", {
    p_staff_code: editTarget.staffCode, p_attendance_date: editTarget.tanggal,
    p_status_mode: nextStatusMode, p_keterangan: nextKet, p_rehat_menit: nextRehat
  });
  if (btn) { btn.disabled = false; btn.textContent = "Simpan"; }

  if (resRpc?.ok) { delete all[key]; localStorage.setItem(STORAGE_KOREKSI_KEY, JSON.stringify(all)); }
  else { all[key] = { ...prev, rehat_menit: nextRehat, keterangan: nextKet, status_mode: nextStatusMode }; localStorage.setItem(STORAGE_KOREKSI_KEY, JSON.stringify(all)); }
  tutupEditAbsen();
  await muatRekapAdmin();
}

async function hapusEditAbsenAdmin() {
  if (!isAdmin || !editTarget) return;
  const all = ambilSemuaKoreksi();
  delete all[`${editTarget.staffCode}_${editTarget.tanggal}`];
  localStorage.setItem(STORAGE_KOREKSI_KEY, JSON.stringify(all));
  await rpcAdmin("admin_koreksi_absensi", {
    p_staff_code: editTarget.staffCode, p_attendance_date: editTarget.tanggal,
    p_status_mode: "asli", p_keterangan: "", p_rehat_menit: 0
  });
  tutupEditAbsen();
  await muatRekapAdmin();
}

function getAuthCabangObj(bCode) {
  const code = normCode(bCode); if (!code) return null;
  try {
    const obj = JSON.parse(localStorage.getItem(`cab_auth_${code}`) || "null");
    return (obj && obj.ok === true && normCode(obj.branchCode) === code) ? obj : null;
  } catch { return null; }
}
function isiFormKredensialCabang() {
  const code = $("aksesCabangSelect")?.value || "MMBC-BGR";
  const auth = getAuthCabangObj(code);
  if ($("aksesUserInput")) $("aksesUserInput").value = auth?.user || "";
  if ($("aksesPassInput")) $("aksesPassInput").value = "";
  resetPassInputs();
}
async function simpanKredensialCabang() {
  const code = $("aksesCabangSelect")?.value || "MMBC-BGR";
  const user = ($("aksesUserInput")?.value || "").trim();
  const pass = ($("aksesPassInput")?.value || "").trim();
  if (!isAdmin) return setBox("aksesMsg", "Sesi admin tidak valid. Keluar lalu login ulang.", "err");
  if (!user) return setBox("aksesMsg", "Username wajib diisi.", "err");
  const data = await rpcAdmin("simpan_user_app", { p_username: user, p_password: pass, p_role: "branch", p_branch_code: code });
  if (data?.ok) {
    setBox("aksesMsg", data.pesan || `Kredensial ${code} tersimpan.`, "ok");
    if ($("aksesPassInput")) $("aksesPassInput").value = "";
    resetPassInputs(); perbaruiBadgeCabang();
  } else setBox("aksesMsg", data?.pesan || "Gagal menyimpan kredensial.", "err");
}

const perbaruiLinkWa = () => { if ($("btnBantuanWaBeranda")) $("btnBantuanWaBeranda").href = `https://wa.me/${CS_WA_NUMBER}?text=${encodeURIComponent("Halo CS, bantuan terkait System Absensi QR.")}`; };
const punyaAksesCabang = bCode => isAdmin || Boolean(getAuthCabangObj(bCode));
async function kunciCabangAktif() {
  if (!cabang) return;
  await tutupKamera(); await hentikanKameraSelfie();
  localStorage.removeItem(`cab_auth_${cabang}`); localStorage.removeItem(`abs_cache_${cabang}`);
  perbaruiBadgeCabang(); keBeranda();
}
function perbaruiBadgeCabang() {
  ["MMBC-BGR","SKJ","MMBC-PDG"].forEach(code => {
    const el = $(`statusCache-${code}`); if (!el) return;
    const ok = punyaAksesCabang(code);
    el.textContent = ok ? "🔓 Login Aktif" : "🔒 Perlu Login";
    el.className = "badge-lock" + (ok ? " badge-open" : "");
  });
}
function klikCabang(code, label) {
  if (punyaAksesCabang(code)) return bukaHalamanCabang(code, label);
  pendingCabang = { code, label };
  if ($("cabLoginLogoWrap")) $("cabLoginLogoWrap").innerHTML = renderLogoMark(code, "sm");
  $("judulLoginCabang").textContent = `Login ${label}`;
  $("cabUser").value = ""; $("cabPass").value = ""; $("cabLoginErr").style.display = "none";
  resetPassInputs(); $("modalCabangLogin").classList.add("open"); setTimeout(() => $("cabUser").focus(), 50);
}
const tutupLoginCabang = () => { pendingCabang = null; resetPassInputs(); $("modalCabangLogin").classList.remove("open"); };
async function submitLoginCabang() {
  if (!pendingCabang) return;
  const { code, label } = pendingCabang, u = $("cabUser").value.trim(), p = $("cabPass").value, e = $("cabLoginErr");
  e.style.display = "none";
  if (!u || !p) { e.style.display = "block"; e.textContent = "Username dan password wajib diisi."; return; }
  const data = await panggilRpcPublik("verifikasi_login_app", { p_username:u, p_password:p, p_scope:"branch", p_branch_code:code });
  if (data?.ok) {
    localStorage.setItem(`cab_auth_${code}`, JSON.stringify({ ok: true, branchCode: code, user: data.username || u, loginAt: Date.now() }));
    perbaruiBadgeCabang(); tutupLoginCabang(); bukaHalamanCabang(code, label);
  } else { e.style.display = "block"; e.textContent = data?.pesan || `Username/password ${label} salah.`; }
}

function bukaFoto(url, caption="") {
  if (!isSafeUrl(url)) return;
  $("fotoBesarImg").src = url;
  $("fotoCaption").textContent = caption || "Foto Selfie Absensi";
  $("modalFoto").classList.add("open");
}
const tutupFoto = () => { $("modalFoto").classList.remove("open"); $("fotoBesarImg").src=""; };
const renderFotoAdminCell = (url, nama, tgl) => {
  if (!url || !isSafeUrl(url)) return `<span class="pill">-</span>`;
  const cap = `${nama||"-"} · ${tgl||""}`;
  return `<button type="button" class="thumb-btn" title="Klik untuk memperbesar foto" onclick="bukaFoto('${escAttr(url)}','${escAttr(cap)}')"><img src="${escAttr(url)}" alt="Selfie ${escAttr(nama||"Staf")}" loading="lazy" /></button>`;
};

document.addEventListener("keydown", e => { if(e.key==="Escape"){ tutupFoto(); tutupLogin(); tutupLoginCabang(); tutupEditAbsen(); tutupNotifSukses(); } });

const qrMilikCabang = (code, b) => (PREFIX_CABANG[b]||[]).some(p => normCode(code).startsWith(p));
function cocokCabang(row, code) {
  if (!code) return true;
  const c=normCode(code), cb=String(row?.cabang||row?.branch_code||row?.branch_name||"").toLowerCase(), id=normCode(row?.id_staf||row?.staff_code||"");
  if (c==="MMBC-BGR") return cb.includes("bogor")||cb.includes("mmbc-bgr")||id.startsWith("MMBC");
  if (c==="MMBC-PDG") return cb.includes("padang")||cb.includes("mmbc-pdg")||id.startsWith("PDG");
  if (c==="SKJ") return cb.includes("skj")||id.startsWith("SKJ");
  return true;
}

async function resetSesiCabang() {
  await hentikanKameraSelfie();
  if (cabang) localStorage.removeItem(`abs_cache_${cabang}`);
  qrKode=""; namaStafAktif=""; blobFoto=null; fotoSudahDiambil=false;
  $("stafAktifBadge").style.display="none"; $("namaStafSaja").textContent="-";
  siapkanOpsiLokasiCabang(cabang);
  $("canvasPreview").style.display="none"; $("btnUlangFoto").style.display="none";
  setTahapScanner("scan"); await bukaKamera();
}
function setTema(code) {
  document.body.classList.toggle("theme-skj", String(code).toUpperCase()==="SKJ");
  $("topSubTitle").textContent = CAPSUP_CABANG[code] ? `${CAPSUP_CABANG[code]} · Scan QR & Selfie Live` : "Scan QR & Selfie";
  perbaruiLinkWa();
}
function showScr(id) {
  ["scrCabang","scrStaf","scrAdmin"].forEach(s => $(s).classList.toggle("active", s===id));
  $("globalTopbar").style.display = id==="scrStaf" ? "none" : "flex";
  $("btnBack").style.display = id==="scrStaf" ? "inline-flex" : "none";
  $("btnBantuanWaBeranda").style.display = id==="scrCabang" ? "inline-flex" : "none";
  $("navAdmin").style.display = id==="scrCabang" ? "inline-flex" : "none";
}
async function keBeranda() {
  await tutupKamera(); await hentikanKameraSelfie();
  cabang=""; qrKode=""; namaStafAktif=""; setTema(""); showScr("scrCabang");
  mountStaticBranchLogos(); updateJamBerjalan(); perbaruiBadgeCabang(); muatCabang();
}

function sinkronkanInfoPeraturanCuti(code) {
  const up = String(code || "").toUpperCase();
  const isMmbc = up === "MMBC-BGR" || up === "MMBC-PDG";

  if ($("judulPeraturanCuti")) {
    $("judulPeraturanCuti").textContent = `Peraturan Cuti · ${CAPSUP_CABANG[up] || up || "Cabang"}`;
  }
  if ($("daftarPeraturanCuti")) {
    const items = isMmbc ? ATURAN_CUTI_MMBC : ATURAN_CUTI_DEFAULT;
    $("daftarPeraturanCuti").innerHTML = items.map(txt => `<li class="cuti-item">${txt}</li>`).join("");
  }
  if ($("catatanPeraturanCuti")) {
    $("catatanPeraturanCuti").textContent = isMmbc
      ? `Ketentuan Peraturan Cuti ini berlaku untuk ${CAPSUP_CABANG[up]} (MMBC Bogor & MMBC Padang).`
      : `Ketentuan Peraturan Cuti untuk ${CAPSUP_CABANG[up] || up}.`;
  }
}

async function kembaliKeMenuCabang() {
  await tutupKamera();
  await hentikanKameraSelfie();
  if ($("stafMenuHome")) $("stafMenuHome").style.display = "block";
  if ($("btnKembaliMenuCabang")) $("btnKembaliMenuCabang").style.display = "none";
  if ($("stafSubStatus")) $("stafSubStatus").textContent = "Menu Utama Cabang";
  ["Scan","Rekap","Jadwal","Cuti"].forEach(k => {
    $("st-" + k)?.classList.remove("active");
    $("p-" + k)?.classList.remove("active");
  });
}

async function bukaHalamanCabang(code, label) {
  if (!punyaAksesCabang(code)) return klikCabang(code, label);
  await tutupKamera(); await hentikanKameraSelfie();
  cabang=code; labelCabang=CAPSUP_CABANG[code]||label; qrKode=""; namaStafAktif=""; blobFoto=null; fotoSudahDiambil=false;
  setTema(code); showScr("scrStaf");
  sinkronkanInfoPeraturanCuti(code);
  if ($("stafHeaderLogoWrap")) $("stafHeaderLogoWrap").innerHTML = `<div style="display:flex;justify-content:center">${renderLogoMark(code,"lg")}</div>`;
  updateJamBerjalan(); $("judulCabang").textContent=labelCabang;
  $("stafAktifBadge").style.display="none"; $("namaStafSaja").textContent="-";
  siapkanOpsiLokasiCabang(code);
  $("canvasPreview").style.display="none"; $("btnUlangFoto").style.display="none";
  isiSelectBulan("blnStafSelect", BULAN_MULAI_DROPDOWN);
  setTahapScanner("scan");
  await kembaliKeMenuCabang();
}

async function tabStaf(t) {
  const validMenu = STAF_MENU_META[t] ? t : "Scan";
  if ($("stafMenuHome")) $("stafMenuHome").style.display = "none";
  if ($("btnKembaliMenuCabang")) $("btnKembaliMenuCabang").style.display = "inline-flex";
  if ($("stafSubStatus")) $("stafSubStatus").textContent = `Menu Aktif: ${STAF_MENU_META[validMenu].title}`;

  ["Scan","Rekap","Jadwal","Cuti"].forEach(k => {
    $("st-"+k)?.classList.toggle("active", k===validMenu);
    $("p-"+k)?.classList.toggle("active", k===validMenu);
  });

  if (validMenu==="Scan") { setTahapScanner("scan"); await hentikanKameraSelfie(); await bukaKamera(); }
  else { await tutupKamera(); await hentikanKameraSelfie(); }
  if (validMenu==="Rekap") muatRekapStaf();
  if (validMenu==="Jadwal") muatGridStaf();
  if (validMenu==="Cuti") sinkronkanInfoPeraturanCuti(cabang);
}

async function bukaKamera() {
  if (scanning || !window.Html5Qrcode) return;
  await hentikanKameraSelfie(); scanner ||= new Html5Qrcode("qrReader"); scanning = true;
  $("btnBukaKamera").disabled = true; $("btnTutupKamera").disabled = false;
  try {
    await scanner.start({ facingMode:"environment" }, { fps:10, qrbox:210 }, async txt => {
      const k = normCode(txt); if (!k) return;
      await tutupKamera(); await verifikasiQrCabang(k);
    }, () => {});
  } catch (err) {
    scanning = false; $("btnBukaKamera").disabled = false; $("btnTutupKamera").disabled = true;
    alert(`Kamera scan gagal dibuka: ${err?.message||"izin kamera ditolak"}.`);
  }
}
async function tutupKamera() {
  if (scanner && scanning) { try { await scanner.stop(); } catch {} }
  scanning = false; $("btnBukaKamera").disabled = false; $("btnTutupKamera").disabled = true;
}
async function mulaiKameraSelfie() {
  await hentikanKameraSelfie(); fotoSudahDiambil=false; blobFoto=null;
  $("canvasPreview").style.display="none"; $("btnUlangFoto").style.display="none"; $("btnAmbilSelfie").style.display="inline-flex";
  const vid = $("selfieVideo"); vid.style.display="block";
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Browser tidak mendukung kamera live.");
    selfieStream = await navigator.mediaDevices.getUserMedia({ video:{facingMode:"user",width:{ideal:720},height:{ideal:960}}, audio:false });
    vid.srcObject = selfieStream; await vid.play();
  } catch (err) {
    alert(`Gagal membuka kamera selfie: ${err?.message||"izinkan akses kamera"}.`);
  }
}
async function hentikanKameraSelfie() {
  if (selfieStream) { selfieStream.getTracks().forEach(tr => tr.stop()); selfieStream = null; }
  const vid = $("selfieVideo"); if (vid) { vid.pause(); vid.srcObject = null; }
}
function gambarWatermarkKeCanvas(sumberEl, isMirrored=true) {
  const vw = sumberEl.videoWidth || sumberEl.naturalWidth || 640, vh = sumberEl.videoHeight || sumberEl.naturalHeight || 480;
  const c = $("canvasPreview"), w = Math.min(800, vw), h = Math.round(vh * (w / vw));
  c.width = w; c.height = h; const ctx = c.getContext("2d");
  ctx.save(); if (isMirrored) { ctx.translate(w, 0); ctx.scale(-1, 1); } ctx.drawImage(sumberEl, 0, 0, w, h); ctx.restore();
  ctx.fillStyle = "rgba(15,23,42,.85)"; ctx.fillRect(0, h - 54, w, 54);
  ctx.fillStyle = "#fff"; ctx.font = "bold 13px Arial";
  ctx.fillText(`${CAPSUP_CABANG[cabang]||labelCabang} | ${namaStafAktif||qrKode} | ${getLokasiAktif()}`, 12, h - 31);
  ctx.fillStyle = "#38bdf8"; ctx.fillText(new Date().toLocaleString("id-ID",{timeZone:"Asia/Jakarta"})+" WIB", 12, h - 12);
  return c;
}
function updateLiveOverlay() {
  if (fotoSudahDiambil && $("canvasPreview").style.display !== "none") {
    const c = gambarWatermarkKeCanvas($("canvasPreview"), false);
    c.toBlob(b => { if (b) blobFoto = b; }, "image/jpeg", 0.82);
  }
}
async function ambilFotoLive() {
  const vid = $("selfieVideo");
  if (!selfieStream || !vid.videoWidth) return alert("Kamera belum siap.");
  const c = gambarWatermarkKeCanvas(vid, true); c.style.display="block"; vid.style.display="none";
  fotoSudahDiambil=true; blobFoto=await new Promise(r => c.toBlob(r,"image/jpeg",0.82));
  $("btnAmbilSelfie").style.display="none"; $("btnUlangFoto").style.display="inline-flex";
}
const ulangFotoLive = async () => { fotoSudahDiambil=false; blobFoto=null; await mulaiKameraSelfie(); };

async function verifikasiQrCabang(code) {
  if (!qrMilikCabang(code, cabang)) { alert(`QR ${code} bukan milik ${labelCabang}.`); await bukaKamera(); return; }
  if (!ipPublik) await ambilIp();
  const d = await panggilRpcPublik("cek_status_absensi", {p_branch_code:cabang,p_staff_code:code,p_client_ip:ipPublik});
  if (!d?.status) { alert(d?.pesan||"QR tidak valid atau jaringan belum sesuai."); await bukaKamera(); return; }
  qrKode=code; namaStafAktif=d.nama||code;
  siapkanOpsiLokasiCabang(cabang);
  $("stafAktifBadge").style.display="flex"; $("lblStafAktif").textContent=namaStafAktif; $("namaStafSaja").textContent=namaStafAktif;
  setTahapScanner("selfie");
  if (d.tipe==="pulang") { $("selfieBox").style.display="none"; await prosesAbsenPulangLangsung(); }
  else { $("selfieBox").style.display="block"; await mulaiKameraSelfie(); }
}
async function prosesAbsenPulangLangsung() {
  if (!ipPublik) await ambilIp();
  const pj = await panggilRpcPublik("proses_absen_pulang", {p_branch_code:cabang,p_staff_code:qrKode,p_client_ip:ipPublik});
  if (pj?.status) { muatRekapStaf(); tampilkanNotifSukses("pulang", pj?.pesan); }
  else alert(pj?.pesan||"Gagal memproses absen pulang.");
}
async function kirimMasuk() {
  if (!qrKode || !qrMilikCabang(qrKode, cabang)) return alert("Scan QR staf cabang yang sesuai dulu.");
  if (!fotoSudahDiambil || !blobFoto) return alert("Ambil foto selfie live terlebih dahulu.");
  if (!ipPublik) await ambilIp();
  const btn = $("btnAbsenSelesai"); btn.disabled=true; btn.textContent="Mengirim...";
  try {
    const path = `${tglWib()}/${qrKode}_${Date.now()}.jpg`;
    const up = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, { method:"POST", headers:{...hGet,"Content-Type":"image/jpeg","x-upsert":"true"}, body:blobFoto });
    if (!up.ok) return alert("Gagal upload foto selfie.");
    const url = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;
    const j = await panggilRpcPublik("proses_absen_masuk", {p_branch_code:cabang,p_staff_code:qrKode,p_location_note:getLokasiAktif(),p_selfie_url:url,p_client_ip:ipPublik});
    if (j?.status) {
      await hentikanKameraSelfie(); blobFoto=null; fotoSudahDiambil=false; $("canvasPreview").style.display="none";
      muatRekapStaf(); tampilkanNotifSukses("masuk", j?.pesan);
    } else alert(j?.pesan||"Absen masuk gagal diproses.");
  } catch (err) { alert(`Kesalahan jaringan: ${err?.message||"coba lagi"}.`); }
  finally { btn.disabled=false; btn.textContent="Kirim Absen"; }
}

async function muatRekapStaf() {
  $("thLogStaf").innerHTML = `<th>Tanggal</th><th>Nama</th><th>Masuk</th><th>Pulang</th><th>Status</th><th>Lokasi</th><th>Foto Selfie</th>`;
  try {
    const r = await api(`v_rekap_absensi?tanggal=eq.${tglWib()}`);
    const rows = (r.ok ? await r.json() : []).filter(x => cocokCabang(x, cabang));
    $("tbRekapStaf").innerHTML = rows.map(x => `<tr>
      <td><span class="pill p-ket">${escAttr(normDate(x.tanggal))}</span></td>
      <td><span class="pill p-ket">${escAttr(x.nama_staf||normCode(x.id_staf||x.staff_code))}</span></td>
      <td>${escAttr(fmtJamMenit(x.jam_masuk))}</td>
      <td>${escAttr(fmtJamMenit(x.jam_pulang))}</td>
      <td><span class="pill">${escAttr(x.status_shift||"-")}</span></td>
      <td><span class="pill p-ket">${escAttr(x.lokasi||x.location_note||"-")}</span></td>
      <td><span class="pill p-priv">Privat</span></td>
    </tr>`).join("") || `<tr><td colspan="7"><span class="pill">Belum ada data log harian untuk ${escAttr(labelCabang||cabang)}</span></td></tr>`;
  } catch {
    $("tbRekapStaf").innerHTML = `<tr><td colspan="7"><span class="pill">Gagal memuat log harian.</span></td></tr>`;
  }
}

async function muatGridStaf() {
  const ym = $("blnStafSelect")?.value || BULAN_MULAI_DROPDOWN;
  isiSelectBulan("blnStafSelect", ym);
  const d = await ambilGrid(cabang, ym), { h, body } = renderGridHtml(d, false, cabang);
  $("thGridStaf").innerHTML = h; $("tbGridStaf").innerHTML = body;
}
