/* admin-panel.js - Modul Panel Admin QR Code Attendance System */
document.addEventListener("mouseup", () => {
  if (typeof isDraggingKuas !== "undefined" && isDraggingKuas && typeof selesaiDragSel === "function") {
    selesaiDragSel();
  }
});

function muatAuditLog() {
  try { return JSON.parse(localStorage.getItem(AUDIT_LOG_KEY) || "[]") || []; } catch { return []; }
}

function catatAuditEdit(kategori, target, detail) {
  const pelaku = getPelakuEdit();
  const entry = { waktu: waktuWibSingkat(), pelaku, kategori, target, detail };
  const list = [entry, ...muatAuditLog()].slice(0, 60);
  try { localStorage.setItem(AUDIT_LOG_KEY, JSON.stringify(list)); } catch {}
  renderAuditLogJadwal();
  return entry;
}

function renderAuditLogJadwal() {
  const box = $("logPerubahanJadwal");
  if (!box) return;
  const items = muatAuditLog().filter(x => x.kategori === "Jadwal").slice(0, 8);
  if (!items.length) {
    box.innerHTML = `<b>Log Perubahan Jadwal:</b> Belum ada perubahan tercatat pada sesi ini.`;
    return;
  }
  box.innerHTML = `<b>Log Perubahan Jadwal (Siapa yang Edit):</b>` + items.map(it =>
    `<div class="audit-item"><b>${escAttr(it.pelaku)}</b> mengubah <b>${escAttr(it.target)}</b> (${escAttr(it.detail)}) · <span style="color:#64748b">${escAttr(it.waktu)} WIB</span></div>`
  ).join("");
}

function getEditorAbsenLabel(kd, tg) {
  const hit = muatAuditLog().find(x => x.kategori === "Absensi" && x.target === `${normCode(kd)}_${normDate(tg)}`);
  return hit ? `${hit.pelaku}` : "-";
}

function sinkronkanLabelTombolDashboard() {
  document.querySelectorAll("[data-btn-dashboard], #btnPanelAdmin, #btnKeAdmin").forEach(el => {
    if (el && el.tagName === "BUTTON") el.textContent = "Dashboard";
  });
}

function terapkanHakAksesUiAdmin() {
  sinkronkanLabelTombolDashboard();
  const full = punyaAksesPenuhAdmin();
  const u = adminSession?.username || "Admin";
  if ($("infoHakAksesAdmin")) {
    $("infoHakAksesAdmin").textContent = full
      ? `Login: ${u} · Hak Akses Penuh`
      : `Login: ${u} · Hak Akses Terbatas (Hanya Jaringan & IP)`;
  }
  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr"].forEach(k => {
    const card = $("admCard-" + k);
    if (!card) return;
    const allowed = bolehAksesMenuAdmin(k);
    card.disabled = !allowed;
    card.classList.toggle("locked-menu", !allowed);
    card.title = allowed ? "" : "Menu terkunci untuk user admin ini (hanya Jaringan & IP)";
  });
}

function refreshGridAdminView(bCode = "") {
  const b = bCode || gridAdminCache.branch || $("gridCabang")?.value || "MMBC-BGR";
  const { h, body } = renderGridHtml(gridAdminCache, true, b);
  $("thGridAdmin").innerHTML = h;
  $("tbGridAdmin").innerHTML = body;
  renderAuditLogJadwal();
}

async function muatSemuaThumbnailRekap() {
  const imgs = Array.from(document.querySelectorAll("#tbSemuaAbsenBulan img[data-foto-raw]"));
  await Promise.all(imgs.map(async img => {
    const signedUrl = await ambilSignedUrlFoto(img.getAttribute("data-foto-raw") || "", 3600);
    if (isSafeUrl(signedUrl)) {
      img.onerror = () => { img.style.display = "none"; if (img.parentElement) img.parentElement.innerHTML = `<span style="color:#e2e8f0;font-size:10px;font-weight:700">Foto</span>`; };
      img.src = signedUrl;
    } else if (img.parentElement) {
      img.parentElement.innerHTML = `<span style="color:#e2e8f0;font-size:10px;font-weight:700">Foto</span>`;
    }
  }));
}

function kembaliKeMenuAdmin() {
  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr"].forEach(k => {
    const p = $("a-" + k);
    if (p) p.classList.remove("active");
  });
  if ($("adminDetailStage")) $("adminDetailStage").style.display = "none";
  if ($("adminMenuHub")) $("adminMenuHub").style.display = "block";
  terapkanHakAksesUiAdmin();
  setTema("");
}

async function keAdmin() {
  sinkronkanLabelTombolDashboard();
  if (!isAdmin) {
    $("inUser").value = "";
    $("inPass").value = "";
    $("loginErr").style.display = "none";
    resetPassInputs();
    $("modalLogin").classList.add("open");
    return;
  }
  await tutupKamera();
  await hentikanKameraSelfie();
  setTema("");
  showScr("scrAdmin");
  kembaliKeMenuAdmin();
  siapkanSemuaDropdownBulan(BULAN_MULAI_DROPDOWN);
  if (!ipPublik) await ambilIp();
  tampilkanIpKeUi();
}

async function loginAdmin() {
  const u = $("inUser").value.trim();
  const p = $("inPass").value;
  const e = $("loginErr");
  e.style.display = "none";
  if (!u || !p) {
    e.style.display = "block";
    e.textContent = "Username dan password wajib diisi.";
    return;
  }
  const data = await panggilRpcPublik("verifikasi_login_app", {
    p_username: u,
    p_password: p,
    p_scope: "admin",
    p_branch_code: null
  });
  if (data?.ok) {
    isAdmin = true;
    simpanSesiAdminMemori(data.username || u, p, data.role || "");
    perbaruiBadgeCabang();
    tutupLogin();
    await keAdmin();
  } else {
    e.style.display = "block";
    e.textContent = data?.pesan || "Username atau password salah.";
  }
}

async function bukaMenuAdmin(t) {
  if (!isAdmin) return keAdmin();
  if (!bolehAksesMenuAdmin(t)) {
    return alert("Akun admin ini hanya memiliki hak akses ke menu Jaringan & IP.");
  }
  if ($("adminMenuHub")) $("adminMenuHub").style.display = "none";
  if ($("adminDetailStage")) $("adminDetailStage").style.display = "block";
  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr"].forEach(k => {
    const p = $("a-" + k);
    if (p) p.classList.toggle("active", k === t);
  });
  const meta = ADMIN_MENU_META[t] || { title: t, desc: "" };
  if ($("adminMenuBannerTitle")) $("adminMenuBannerTitle").textContent = meta.title;
  if ($("adminMenuBannerDesc")) $("adminMenuBannerDesc").textContent = meta.desc;
  if (t === "Jaringan" || t === "Akses") setTema("");
  if (t === "Jaringan") {
    tampilkanIpKeUi();
    await muatCabang();
    await muatDaftarWifiCabang();
  }
  if (t === "Akses") isiFormKredensialCabang();
  if (t === "Qr") await buatQrCabang();
  if (t === "Jadwal") {
    await panggilRpcPublik("reset_cuti_tahunan_oktober", {});
    isiSelectBulan("blnAdminSelect", $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN);
    await muatGridAdmin();
  }
  if (t === "Rekap") {
    isiSelectBulan("fBulanSelect", $("fBulanSelect")?.value || BULAN_MULAI_DROPDOWN);
    await muatRekapAdmin();
  }
}

/* --- JARINGAN & IP --- */
const pakaiIpSekarangKeForm = () => {
  if (!ipPublik) return refreshIpTerdeteksi();
  $("wifiIp").value = ipPublik;
};

function toggleFormTambahWifi(forceState) {
  if (!isAdmin) return;
  const box = $("formTambahWifiBox");
  if (!box) return;
  const open = typeof forceState === "boolean" ? forceState : (box.style.display === "none");
  box.style.display = open ? "block" : "none";
  if (open) {
    $("tambahWifiCabang").value = "MMBC-BGR";
    $("wifiNama").value = "";
    $("wifiIp").value = "";
    $("wifiNama").focus();
  }
}

async function togglePublik(code, val) {
  if (!isAdmin) return;
  const data = await rpcAdmin("admin_toggle_branch_public", {
    p_branch_code: code,
    p_allow_public_ip: Boolean(val)
  });
  if (data?.ok) {
    setBox("modeMsg", data.pesan || `Mode cabang ${code} diperbarui.`, "ok");
    await muatCabang();
  } else {
    setBox("modeMsg", data?.pesan || "Gagal mengubah mode publik cabang.", "err");
  }
}

function sinkronkanTampilanWifi(selectedId = "") {
  const aktifList = daftarWifi.filter(w => w.is_active !== false);
  const sel = $("pilihWifiUpdate");
  if (sel) {
    const targetId = selectedId || sel.value || "";
    sel.innerHTML = aktifList.length
      ? aktifList.map(w => `<option value="${escAttr(w.id)}">[${escAttr(kodeCabangDariId(w.branch_id) || "-")}] ${escAttr(w.wifi_name)} (${escAttr(w.public_ip || "-")})</option>`).join("")
      : `<option value="">-- Belum ada Wi-Fi aktif --</option>`;
    if (targetId && aktifList.some(w => String(w.id) === String(targetId))) sel.value = String(targetId);
  }
  if ($("tbDaftarWifi")) {
    $("tbDaftarWifi").innerHTML = aktifList.map((w, idx) => {
      const kd = kodeCabangDariId(w.branch_id) || "-";
      return `<tr>
        <td class="sticky-no">${idx + 1}</td>
        <td>${kd !== "-" ? renderBranchLogoBadge(kd) : `<span class="pill p-ket">${escAttr(kd)}</span>`}</td>
        <td><span class="pill p-ket">${escAttr(w.wifi_name)}</span></td>
        <td><span class="pill p-ket-mono">${escAttr(w.public_ip || "-")}</span></td>
        <td><span class="pill p-on">Digunakan</span></td>
        <td><div class="flex-row" style="justify-content:center;gap:4px">
          <button type="button" class="btn btn-xs" onclick="toggleAktifWifi('${escAttr(w.id)}',false)">Nonaktif</button>
          <button type="button" class="btn btn-xs" onclick="hapusWifiCabang('${escAttr(w.id)}','${escAttr(w.wifi_name)}','${escAttr(w.public_ip || "")}')">Hapus</button>
        </div></td>
      </tr>`;
    }).join("") || `<tr><td colspan="6"><span class="pill">Tidak ada Wi-Fi aktif yang sedang digunakan.</span></td></tr>`;
  }
}

const onPilihWifiUpdate = () => { $("wifiMsg").style.display = "none"; };

async function muatDaftarWifiCabang(selectedId = "") {
  if (!Object.keys(mapCabang).length) await muatCabang();
  try {
    const r = await api("office_networks?select=id,branch_id,wifi_name,public_ip,is_active&order=wifi_name.asc");
    const rows = r.ok ? await r.json() : [];
    daftarWifi = Array.isArray(rows) ? rows : [];
  } catch {
    daftarWifi = [];
  }
  sinkronkanTampilanWifi(selectedId);
}

async function perbaruiIpWifiTerpilih() {
  if (!isAdmin) return;
  if (!ipPublik) await ambilIp();
  const item = daftarWifi.find(w => String(w.id) === String($("pilihWifiUpdate").value));
  if (!item) return setBox("wifiMsg", "Pilih nama Wi-Fi terlebih dahulu.", "err");
  if (!ipPublik) return setBox("wifiMsg", "IP publik tidak terdeteksi. Klik Cek Ulang IP.", "err");
  const data = await rpcAdmin("admin_upsert_office_network", {
    p_id: item.id,
    p_branch_id: item.branch_id || null,
    p_wifi_name: item.wifi_name || null,
    p_public_ip: ipPublik,
    p_is_active: true
  });
  if (data?.ok) {
    setBox("wifiMsg", `IP Wi-Fi "${item.wifi_name}" diperbarui menjadi ${ipPublik}. Daftar di bawah otomatis terupdate.`, "ok");
    await muatDaftarWifiCabang(item.id);
  } else {
    setBox("wifiMsg", data?.pesan || "Gagal memperbarui IP Wi-Fi.", "err");
  }
}

async function simpanWifiBaru() {
  if (!isAdmin) return;
  const code = $("tambahWifiCabang").value;
  const b = mapCabang[code];
  const nama = $("wifiNama").value.trim();
  const ip = $("wifiIp").value.trim();
  if (!b || !nama || !ip) return setBox("tambahWifiMsg", "Pilih cabang, isi Nama Wi-Fi, dan Nomor IP.", "err");
  const data = await rpcAdmin("admin_upsert_office_network", {
    p_id: null,
    p_branch_id: b.id,
    p_wifi_name: nama,
    p_public_ip: ip,
    p_is_active: true
  });
  if (data?.ok) {
    setBox("tambahWifiMsg", `Wi-Fi "${nama}" (${ip}) ditambahkan ke ${code}.`, "ok");
    $("wifiNama").value = "";
    $("wifiIp").value = "";
    toggleFormTambahWifi(false);
    await muatDaftarWifiCabang(data?.data?.id || "");
  } else {
    setBox("tambahWifiMsg", data?.pesan || "Gagal menyimpan Wi-Fi baru.", "err");
  }
}

async function hapusWifiCabang(wifiId, namaWifi, ipWifi) {
  if (!isAdmin || !confirm(`Hapus Wi-Fi "${namaWifi}" (${ipWifi || "-"})?`)) return;
  const data = await rpcAdmin("admin_delete_office_network", { p_id: wifiId });
  if (data?.ok) {
    setBox("tambahWifiMsg", `Wi-Fi "${namaWifi}" dihapus.`, "ok");
    await muatDaftarWifiCabang();
  } else {
    setBox("tambahWifiMsg", data?.pesan || "Gagal menghapus data Wi-Fi.", "err");
  }
}

async function toggleAktifWifi(wifiId, nextVal) {
  if (!isAdmin) return;
  const item = daftarWifi.find(w => String(w.id) === String(wifiId));
  const data = await rpcAdmin("admin_upsert_office_network", {
    p_id: wifiId,
    p_branch_id: item?.branch_id || null,
    p_wifi_name: item?.wifi_name || null,
    p_public_ip: item?.public_ip || null,
    p_is_active: Boolean(nextVal)
  });
  if (data?.ok) await muatDaftarWifiCabang();
  else setBox("tambahWifiMsg", data?.pesan || "Gagal mengubah status Wi-Fi.", "err");
}

/* --- JADWAL BULANAN --- */
async function kirimBatchJadwal(rows, chunkSize = 50) {
  let totalTersimpan = 0;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const res = await rpcAdmin("admin_upsert_schedules", { p_rows: chunk });
    const gagalRpc = !res || res.ok === false || res.status === false;
    if (gagalRpc) {
      return {
        ok: false,
        pesan: res?.pesan || res?.message || res?.error || `Gagal menyimpan batch ke-${Math.floor(i / chunkSize) + 1} ke Supabase.`
      };
    }
    totalTersimpan += Number(res.count ?? res.upserted ?? chunk.length);
  }
  return { ok: true, pesan: `${totalTersimpan} jadwal tersimpan.` };
}

function gabungkanMapJadwalDenganOverride(freshGrid, savedRows = []) {
  const mergedMap = { ...(freshGrid?.map || {}) };
  savedRows.forEach(r => {
    const sid = normStaffId(r.staff_id);
    const ymd = toYmd(r.work_date);
    mergedMap[sid] = { ...(mergedMap[sid] || {}), [ymd]: r.shift_code };
  });
  return { ...(freshGrid || {}), map: mergedMap };
}

function renderKuasToolbar(bCode) {
  const bar = $("kuasToolbar");
  if (!bar) return;
  const b = String(bCode || gridAdminCache.branch || "MMBC-BGR").toUpperCase();
  const daftarStatus = getShiftOptionsByBranch(b);
  if (kuasAktif && !daftarStatus.some(s => s.toLowerCase() === kuasAktif.toLowerCase())) kuasAktif = "";
  const btns = daftarStatus.map(st => {
    const up = st.toUpperCase();
    const extraCls = up === "OFF" ? "k-off" : ((up === "CUTI" || up === "CN") ? "k-cuti" : (up === "M" ? "k-m" : (up === "L" ? "k-l" : "")));
    const titleAttr = up === "M" ? ` title="Shift Malam (M)"` : (up === "L" ? ` title="Lapangan (L)"` : "");
    return `<button type="button" class="kuas-btn ${extraCls} ${kuasAktif.toLowerCase() === st.toLowerCase() ? "active" : ""}"${titleAttr} onclick="pilihKuasJadwal('${escAttr(st)}')">${escAttr(st)}</button>`;
  }).join("");
  bar.innerHTML = `<span class="kuas-label">Kuas Cepat:</span><button type="button" class="kuas-btn kuas-normal ${kuasAktif === "" ? "active" : ""}" onclick="pilihKuasJadwal('')">Klik Normal</button>${btns}`;
  const wrap = $("wrapGridAdmin");
  if (wrap) wrap.classList.toggle("grid-paint-mode", Boolean(kuasAktif));
}

function pilihKuasJadwal(statusVal) {
  kuasAktif = String(statusVal || "");
  renderKuasToolbar(gridAdminCache.branch || $("gridCabang")?.value || "MMBC-BGR");
}

function tandaiSelKuas(staffId, workDate, pillEl) {
  if (!isAdmin || !kuasAktif || isSavingGrid) return;
  const ymd = toYmd(workDate);
  const sidNorm = normStaffId(staffId);
  const key = `${sidNorm}|${ymd}`;
  const cur = ((gridAdminCache.map || {})[sidNorm] || {})[ymd] || "-";
  if (!pendingPaintMap[key]) {
    pendingPaintMap[key] = { staff_id: staffId, work_date: ymd, shift_code: kuasAktif, prev_shift: cur };
  } else {
    pendingPaintMap[key].shift_code = kuasAktif;
  }
  if (pillEl) {
    pillEl.className = `pill ${getShiftPillClass(kuasAktif)} paint-pending`;
    pillEl.textContent = kuasAktif;
  }
}

function mulaiDragSel(staffId, workDate, pillEl, ev) {
  if (!isAdmin || !kuasAktif || isSavingGrid || (ev && ev.button !== 0)) return;
  isDraggingKuas = true;
  pendingPaintMap = {};
  tandaiSelKuas(staffId, workDate, pillEl);
}

function masukDragSel(staffId, workDate, pillEl) {
  if (isDraggingKuas && kuasAktif) tandaiSelKuas(staffId, workDate, pillEl);
}

async function selesaiDragSel() {
  if (!isDraggingKuas) return;
  isDraggingKuas = false;
  const rawItems = Object.values(pendingPaintMap);
  pendingPaintMap = {};
  const rows = rawItems.map(({ staff_id, work_date, shift_code }) => ({ staff_id, work_date: toYmd(work_date), shift_code }));
  if (!rows.length || isSavingGrid) return;
  isSavingGrid = true;
  const b = gridAdminCache.branch || $("gridCabang")?.value || "MMBC-BGR";
  const ym = gridAdminCache.ym || $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  try {
    setBox("gridMsg", `Menyimpan ${rows.length} jadwal (${kuasAktif}) ke database...`);
    const data = await kirimBatchJadwal(rows, 50);
    if (data?.ok) {
      const first = rawItems[0];
      const nmFirst = (gridAdminCache.staff || []).find(s => normStaffId(s.id) === normStaffId(first.staff_id))?.full_name || "-";
      catatAuditEdit("Jadwal", `${nmFirst} (${rows.length} sel)`, `${first.prev_shift} -> ${first.shift_code}`);
      const fresh = await ambilGrid(b, ym);
      gridAdminCache = { branch: b, ym, ...gabungkanMapJadwalDenganOverride(fresh, rows) };
      refreshGridAdminView(b);
      setBox("gridMsg", `${rows.length} sel tersimpan ke database menjadi "${kuasAktif}" oleh ${getPelakuEdit()}.`, "ok");
    } else {
      setBox("gridMsg", `Gagal simpan ke database: ${data?.pesan || "Cek RPC admin_upsert_schedules"}.`, "err");
      const fresh = await ambilGrid(b, ym);
      gridAdminCache = { branch: b, ym, ...fresh };
      refreshGridAdminView(b);
    }
  } finally {
    isSavingGrid = false;
  }
}

async function klikSel(staffId, workDate, cur) {
  if (!isAdmin || isSavingGrid || kuasAktif) return;
  isSavingGrid = true;
  try {
    const b = gridAdminCache.branch || $("gridCabang")?.value || "MMBC-BGR";
    const ym = gridAdminCache.ym || $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
    const seq = getShiftOptionsByBranch(b);
    const curClean = String(cur || "").trim();
    const idx = seq.findIndex(v => v.toLowerCase() === curClean.toLowerCase());
    const nxt = (curClean === "-" || idx === -1) ? seq[0] : seq[(idx + 1) % seq.length];
    const ymd = toYmd(workDate);
    const sidNorm = normStaffId(staffId);
    const namaStaf = (gridAdminCache.staff || []).find(s => normStaffId(s.id) === sidNorm)?.full_name || "-";
    const savedRow = [{ staff_id: staffId, work_date: ymd, shift_code: nxt }];
    const data = await rpcAdmin("admin_upsert_schedules", { p_rows: savedRow });
    if (data?.ok && data?.status !== false) {
      catatAuditEdit("Jadwal", `${namaStaf} · ${ymd}`, `${cur} -> ${nxt}`);
      const fresh = await ambilGrid(b, ym);
      gridAdminCache = { branch: b, ym, ...gabungkanMapJadwalDenganOverride(fresh, savedRow) };
      refreshGridAdminView(b);
      setBox("gridMsg", `${namaStaf} · ${ymd}: ${cur} -> ${nxt} (tersimpan oleh ${getPelakuEdit()})`, "ok");
    } else {
      setBox("gridMsg", `Gagal simpan: ${data?.pesan || data?.message || "Gagal mengubah jadwal di database."}`, "err");
    }
  } finally {
    isSavingGrid = false;
  }
}

function perbaruiTombolUndoJadwal() {
  const btn = $("btnUndoDefaultBulan");
  if (!btn) return;
  const b = $("gridCabang")?.value || "MMBC-BGR";
  const ym = $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  btn.style.display = (backupJadwalBulan && backupJadwalBulan.branch === b && backupJadwalBulan.ym === ym && backupJadwalBulan.rows?.length) ? "inline-flex" : "none";
}

function onFilterGridAdminChange() {
  perbaruiTombolUndoJadwal();
  muatGridAdmin();
}

async function muatGridAdmin() {
  const b = $("gridCabang").value;
  const ym = $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  isiSelectBulan("blnAdminSelect", ym);
  setTema(b);
  if ($("gridAdminLogoBadge")) $("gridAdminLogoBadge").innerHTML = renderBranchLogoBadge(b);
  renderKuasToolbar(b);
  const d = await ambilGrid(b, ym);
  gridAdminCache = { branch: b, ym, ...d };
  perbaruiTombolUndoJadwal();
  refreshGridAdminView(b);
}

async function isiDefaultBulan() {
  if (!isAdmin) return;
  const b = $("gridCabang").value;
  const ym = $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  const infoCabang = b === "MMBC-PDG" ? " (S1: Retna, Desi, Sesti · S2: Bobby, M Akin, Gustrinaldi)" : (b === "MMBC-BGR" ? " (Sukron Mamun ke bawah langsung S2, di atasnya S1)" : ` menjadi "On"`);
  if (!confirm(`Isi seluruh jadwal ${CAPSUP_CABANG[b] || b} bulan ${namaBulanYm(ym)}${infoCabang}?`)) return;
  const d = await ambilGrid(b, ym);
  const rows = [];
  const snapshotRows = [];
  let mulaiSukronBgr = false;
  d.staff.forEach((s, staffIdx) => {
    const sid = normStaffId(s.id);
    const namaNorm = String(s.full_name || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (b === "MMBC-BGR" && namaNorm.includes("sukron mamun")) mulaiSukronBgr = true;
    for (let day = 1; day <= d.days; day++) {
      const workDate = `${d.y}-${String(d.m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const prevShift = ((d.map || {})[sid] || {})[workDate];
      if (prevShift && prevShift !== "-") snapshotRows.push({ staff_id: s.id, work_date: workDate, shift_code: prevShift });
      rows.push({
        staff_id: s.id,
        work_date: workDate,
        shift_code: b === "MMBC-PDG" ? tentukanShiftDefaultPdg(s, staffIdx) : (b === "SKJ" ? "On" : (mulaiSukronBgr ? "S2" : "S1"))
      });
    }
  });
  const data = await kirimBatchJadwal(rows, 50);
  if (data?.ok) {
    backupJadwalBulan = snapshotRows.length ? { branch: b, ym, rows: snapshotRows } : null;
    perbaruiTombolUndoJadwal();
    catatAuditEdit("Jadwal", `${CAPSUP_CABANG[b] || b} · ${namaBulanYm(ym)}`, `Isi Default (${rows.length} sel)`);
    setBox("gridMsg", `${data.pesan || `Tersimpan ${rows.length} jadwal default.`}${snapshotRows.length ? " Klik 'Kembalikan (Reset)' jika tidak sengaja terklik." : ""}`, "ok");
    await muatGridAdmin();
  } else {
    setBox("gridMsg", data?.pesan || "Gagal menyimpan jadwal default.", "err");
  }
}

async function kembalikanJadwalSebelumnya() {
  if (!isAdmin || !backupJadwalBulan?.rows?.length) return;
  if (!confirm(`Kembalikan jadwal ${CAPSUP_CABANG[backupJadwalBulan.branch] || backupJadwalBulan.branch} (${namaBulanYm(backupJadwalBulan.ym)}) ke kondisi sebelum Isi Default?`)) return;
  const data = await kirimBatchJadwal(backupJadwalBulan.rows, 50);
  if (data?.ok) {
    catatAuditEdit("Jadwal", `${CAPSUP_CABANG[backupJadwalBulan.branch] || backupJadwalBulan.branch} · ${namaBulanYm(backupJadwalBulan.ym)}`, "Reset ke kondisi sebelumnya");
    backupJadwalBulan = null;
    perbaruiTombolUndoJadwal();
    setBox("gridMsg", "Jadwal berhasil dikembalikan ke kondisi sebelumnya.", "ok");
    await muatGridAdmin();
  } else {
    setBox("gridMsg", data?.pesan || "Gagal mengembalikan jadwal sebelumnya.", "err");
  }
}

/* --- REKAP & JAM KERJA + EDIT / HAPUS / EXPORT --- */
function bersihkanLabelTerlambat(rawStatus, jamMasuk, jamPulang) {
  const cleaned = String(rawStatus || "")
    .replace(/\s*[·|-]\s*(terlambat|telat|late)\b/ig, "")
    .replace(/\b(terlambat|telat|late)\s*[·|-]\s*/ig, "")
    .replace(/\b(terlambat|telat|late)\b/ig, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return (cleaned && cleaned !== "-") ? cleaned : ((jamMasuk && !jamPulang) ? "TAP" : "Hadir");
}

function formatStatusAbsenBulanan(jamMasuk, jamPulang, statusShift, statusMode = "asli") {
  const raw = String(statusShift || "").trim();
  const isLate = statusMode === "tidak_terlambat" ? false : /terlambat|telat|late/i.test(raw);
  const isTap = Boolean(jamMasuk && !jamPulang);
  if (statusMode === "hadir" && !isTap) return { label: "Hadir", cls: "p-on", isLate: false, isTap: false };
  if (statusMode === "tidak_terlambat") return { label: bersihkanLabelTerlambat(raw, jamMasuk, jamPulang), cls: isTap ? "p-cuti" : "p-on", isLate: false, isTap };
  if (isTap) return { label: isLate ? "Telat · TAP" : "TAP", cls: "p-cuti", isLate, isTap: true };
  if (!jamMasuk && jamPulang) return { label: "Tanpa Masuk", cls: "p-off", isLate: false, isTap: false };
  if (isLate) return { label: raw || "Terlambat", cls: "p-off", isLate: true, isTap: false };
  return { label: raw && raw !== "-" ? raw : "Hadir", cls: "p-on", isLate: false, isTap: false };
}

function downloadXls(html, filename) {
  const blob = new Blob(["\ufeff" + html], { type: "application/vnd.ms-excel;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const getFilteredRekapCache = () => {
  const q = ($("cariRekapInput")?.value || "").trim().toLowerCase();
  const matchQ = item => !q || String(item.nama_staf || "").toLowerCase().includes(q);
  return {
    summaryFiltered: rekapBulanCache.staffSummary.filter(matchQ),
    absenFiltered: rekapBulanCache.absenRows.filter(matchQ)
  };
};

function renderRekapBulanan() {
  const { summaryFiltered, absenFiltered } = getFilteredRekapCache();
  const isSkjMode = rekapBulanCache.isSkj;
  const showGaji = isSkjMode && rekapBulanCache.tarif > 0;

  $("thRekapPerStaf").innerHTML = isSkjMode
    ? `<tr><th class="sticky-no">No</th><th class="sticky-n">Nama Staf</th><th>Bulan</th><th>Hadir</th><th>Telat</th><th>TAP</th><th>Total Jam</th>${showGaji ? `<th>Estimasi Gaji</th>` : ``}</tr>`
    : `<tr><th class="sticky-no">No</th><th class="sticky-n">Nama Staf</th><th>Bulan</th><th>Hadir</th><th>Telat</th><th>TAP</th><th>Total Uang Makan</th></tr>`;

  $("tbRekapPerStaf").innerHTML = summaryFiltered.map((st, idx) => {
    const gajiStr = rp(Math.round(Number((st.totalMenit / 60).toFixed(2)) * rekapBulanCache.tarif));
    const baseCells = `<td class="sticky-no">${idx + 1}</td><td class="sticky-n"><span class="pill p-ket sticky-n-text">${escAttr(st.nama_staf)}</span></td><td><span class="pill">${escAttr(rekapBulanCache.labelBln)}</span></td><td><span class="pill p-on">${st.hadir}</span></td><td><span class="pill ${st.telat > 0 ? "p-on" : ""}">${st.telat}</span></td><td><span class="pill ${st.tap > 0 ? "p-cuti" : ""}">${st.tap}</span></td>`;
    return isSkjMode
      ? `<tr>${baseCells}<td><span class="pill p-ket">${fmtDurasi(st.totalMenit)}</span></td>${showGaji ? `<td><span class="pill p-on">${escAttr(gajiStr)}</span></td>` : ``}</tr>`
      : `<tr>${baseCells}<td><span class="pill p-ket">${escAttr(rp(Number(st.hadir || 0) * UANG_MAKAN_HARIAN))}</span></td></tr>`;
  }).join("") || `<tr><td colspan="${isSkjMode ? (showGaji ? 8 : 7) : 7}"><span class="pill">Belum ada rekap staf pada ${escAttr(rekapBulanCache.labelBln)}.</span></td></tr>`;

  $("tbSemuaAbsenBulan").innerHTML = absenFiltered.map((r, idx) => {
    const durStr = r.menit > 0 ? fmtDurasi(r.menit) : "-";
    const ketText = r.keterangan ? `<span class="pill p-ket">${escAttr(r.keterangan)}</span>` : `<span class="pill">-</span>`;
    const editorLbl = getEditorAbsenLabel(r.id_staf, r.tanggal);
    return `<tr>
      <td class="sticky-no">${idx + 1}</td><td><span class="pill p-ket">${escAttr(r.tanggal)}</span></td><td class="sticky-n"><span class="pill p-ket sticky-n-text">${escAttr(r.nama_staf)}</span></td>
      <td>${r.jam_masuk ? `<span class="pill">${escAttr(fmtJamMenit(r.jam_masuk))}</span>` : `<span class="pill">-</span>`}</td>
      <td>${r.jam_pulang ? `<span class="pill">${escAttr(fmtJamMenit(r.jam_pulang))}</span>` : `<span class="pill">-</span>`}</td>
      <td><span class="pill ${r.menit > 0 ? "p-on" : ""}">${escAttr(durStr)}</span></td>
      <td><span class="pill ${escAttr(r.statusInfo.cls)}">${escAttr(r.statusInfo.label)}</span></td>
      <td>${ketText}</td>
      <td><span class="pill ${editorLbl !== "-" ? "p-ket" : ""}">${escAttr(editorLbl)}</span></td>
      <td>${renderFotoAdminCell(r.fotoUrl, r.nama_staf, r.tanggal)}</td>
      <td><button type="button" class="btn btn-xs" onclick="bukaEditAbsen('${escAttr(r.id_staf)}','${escAttr(r.nama_staf)}','${escAttr(r.tanggal)}',${Number(r.rehat_menit || 0)},'${escAttr(r.keterangan || "")}','${escAttr(r.statusMode || "asli")}','${escAttr(rekapBulanCache.cabang)}')">Edit</button></td>
      <td><button type="button" class="btn btn-xs" onclick="hapusBarisAbsenAdmin('${escAttr(r.id_staf)}','${escAttr(r.nama_staf)}','${escAttr(r.tanggal)}')">Hapus</button></td>
    </tr>`;
  }).join("") || `<tr><td colspan="12"><span class="pill">Belum ada data absen masuk/pulang pada ${escAttr(rekapBulanCache.labelBln)}.</span></td></tr>`;

  if ($("infoRingkasanBulan")) $("infoRingkasanBulan").textContent = `${CAPSUP_CABANG[rekapBulanCache.cabang] || rekapBulanCache.cabang} · ${rekapBulanCache.labelBln} (${summaryFiltered.length} staf)`;
  if ($("infoJumlahAbsenBulan")) $("infoJumlahAbsenBulan").textContent = `${absenFiltered.length} catatan absen`;
  muatSemuaThumbnailRekap();
}

function exportExcelRekapBulanan() {
  const { summaryFiltered, absenFiltered } = getFilteredRekapCache();
  if (!summaryFiltered.length && !absenFiltered.length) return alert("Tidak ada data untuk di-export.");
  const isSkjMode = rekapBulanCache.isSkj;
  const showGaji = isSkjMode && rekapBulanCache.tarif > 0;
  const sumHead = isSkjMode
    ? `<tr><th>No</th><th>Nama Staf</th><th>Bulan</th><th>Hadir</th><th>Telat</th><th>TAP</th><th>Total Jam</th>${showGaji ? `<th>Estimasi Gaji</th>` : ``}</tr>`
    : `<tr><th>No</th><th>Nama Staf</th><th>Bulan</th><th>Hadir</th><th>Telat</th><th>TAP</th><th>Total Uang Makan</th></tr>`;
  const sumHtml = summaryFiltered.map((st, idx) => {
    const base = `<tr><td>${idx + 1}</td><td>${escExcel(st.nama_staf)}</td><td>${escExcel(rekapBulanCache.labelBln)}</td><td>${st.hadir}</td><td>${st.telat}</td><td>${st.tap}</td>`;
    return isSkjMode
      ? `${base}<td>${fmtDurasi(st.totalMenit)}</td>${showGaji ? `<td>${Math.round(Number((st.totalMenit / 60).toFixed(2)) * rekapBulanCache.tarif)}</td>` : ``}</tr>`
      : `${base}<td>${Number(st.hadir || 0) * UANG_MAKAN_HARIAN}</td></tr>`;
  }).join("");
  const detHtml = absenFiltered.map((r, idx) =>
    `<tr><td>${idx + 1}</td><td>${escExcel(r.tanggal)}</td><td>${escExcel(r.nama_staf)}</td><td>${r.jam_masuk ? escExcel(fmtJamMenit(r.jam_masuk)) : "-"}</td><td>${r.jam_pulang ? escExcel(fmtJamMenit(r.jam_pulang)) : "-"}</td><td>${r.menit > 0 ? fmtDurasi(r.menit) : "-"}</td><td>${escExcel(r.statusInfo.label)}</td><td>${escExcel(r.keterangan || "-")}</td><td>${escExcel(getEditorAbsenLabel(r.id_staf, r.tanggal))}</td><td>${escExcel(normalisasiUrlFoto(r.fotoUrl) || "-")}</td></tr>`
  ).join("");
  downloadXls(
    `<html><head><meta charset="UTF-8"/></head><body><table border="1"><thead>${sumHead}</thead><tbody>${sumHtml}</tbody></table><br/><table border="1"><thead><tr><th>No</th><th>Tanggal</th><th>Nama Staf</th><th>Masuk</th><th>Pulang</th><th>Durasi</th><th>Status</th><th>Keterangan</th><th>Diubah Oleh</th><th>Link Foto</th></tr></thead><tbody>${detHtml}</tbody></table></body></html>`,
    `Rekap_${rekapBulanCache.cabang}_${rekapBulanCache.ym || BULAN_MULAI_DROPDOWN}.xls`
  );
}

async function muatRekapAdmin() {
  const c = $("fCabang").value || "MMBC-BGR";
  setTema(c);
  const ym = $("fBulanSelect")?.value || BULAN_MULAI_DROPDOWN;
  isiSelectBulan("fBulanSelect", ym);
  const isSkjMode = String(c).toUpperCase() === "SKJ";
  const labelBln = namaBulanYm(ym);
  const tarif = Math.max(0, Number($("tarifPerJam")?.value) || 0);
  if ($("wrapTarifJam")) $("wrapTarifJam").style.display = isSkjMode ? "inline-flex" : "none";
  const [y, m] = ym.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const d1 = `${y}-${String(m).padStart(2, "0")}-01`;
  const d2 = `${y}-${String(m).padStart(2, "0")}-${String(days).padStart(2, "0")}`;
  if (!mapCabang[c]?.id) await muatCabang();
  const bId = mapCabang[c]?.id || "";
  try {
    const stRes = await api("staff?select=id,staff_code,full_name,branch_id,is_active&order=staff_code.asc");
    const activeStaff = (stRes.ok ? await stRes.json() : []).filter(s => s.is_active !== false);
    const fStaff = activeStaff.filter(s => (bId && String(s.branch_id) === String(bId)) || cocokCabang(s, c));
    const staffList = urutkanStafCabang(fStaff.length ? fStaff : activeStaff.filter(s => cocokCabang(s, c)), c);
    const logUrl = `attendance_logs?select=*${bId ? `&branch_id=eq.${bId}` : ""}&attendance_date=gte.${d1}&attendance_date=lte.${d2}`;
    const scRows = isAdmin
      ? (Array.isArray(await rpcAdmin("admin_get_schedules", { p_start_date: d1, p_end_date: d2 })) ? await rpcAdmin("admin_get_schedules", { p_start_date: d1, p_end_date: d2 }) : [])
      : ((await api(`schedules?select=staff_id,work_date,shift_code&work_date=gte.${d1}&work_date=lte.${d2}`)).ok ? await (await api(`schedules?select=staff_id,work_date,shift_code&work_date=gte.${d1}&work_date=lte.${d2}`)).json() : []);
    const [rkRes, lgRes] = await Promise.all([api(`v_rekap_absensi?tanggal=gte.${d1}&tanggal=lte.${d2}&order=tanggal.desc`), api(logUrl)]);
    const rawRows = (rkRes.ok ? await rkRes.json() : []).filter(x => cocokCabang(x, c));
    const logRows = lgRes.ok ? await lgRes.json() : [];
    const staffIdToCode = {}, dbLogMap = {}, grup = {};
    staffList.forEach(s => {
      const kd = normCode(s.staff_code);
      staffIdToCode[normStaffId(s.id)] = kd;
      if (kd) grup[kd] = { id_staf: kd, nama_staf: s.full_name || "-", hadir: 0, telat: 0, tap: 0, totalMenit: 0 };
    });
    (logRows || []).forEach(l => {
      const kd = staffIdToCode[normStaffId(l.staff_id)];
      if (kd) dbLogMap[`${kd}_${toYmd(l.attendance_date)}`] = l;
    });
    const absenRows = [];
    rawRows.forEach(x => {
      const kd = normCode(x.id_staf || x.staff_code);
      const tg = toYmd(x.tanggal);
      if (!kd || !tg || isRowDihapusLokal(kd, tg)) return;
      const nama = x.nama_staf || x.full_name || grup[kd]?.nama_staf || "-";
      grup[kd] ||= { id_staf: kd, nama_staf: nama, hadir: 0, telat: 0, tap: 0, totalMenit: 0 };
      const kor = getKoreksiRow(kd, tg);
      const dbLog = dbLogMap[`${kd}_${tg}`];
      const jm = x.jam_masuk;
      const jp = x.jam_pulang;
      const rm = isSkjMode ? Math.max(0, Number(kor?.rehat_menit ?? dbLog?.break_minutes ?? 0)) : 0;
      const ket = kor?.keterangan ?? dbLog?.admin_note ?? x.keterangan ?? x.catatan ?? x.notes ?? "";
      const rawStatus = dbLog?.result_label || x.status_shift;
      const statusMode = kor?.status_mode || dbLog?.status_mode || (dbLog && dbLog.is_late === false && /terlambat|telat/i.test(String(x.status_shift || "")) ? "tidak_terlambat" : "asli");
      const menit = hitungMenitKerja(jm, jp, rm);
      const statusInfo = formatStatusAbsenBulanan(jm, jp, rawStatus, statusMode);
      const fotoUrl = ambilFotoRow(x) || ambilFotoRow(dbLog);
      if (isHadirSahRow(jm, statusInfo.label, statusMode)) grup[kd].hadir += 1;
      if (statusInfo.isLate) grup[kd].telat += 1;
      if (statusInfo.isTap) grup[kd].tap += 1;
      grup[kd].totalMenit += menit;
      absenRows.push({ tanggal: tg, id_staf: kd, nama_staf: nama, jam_masuk: jm, jam_pulang: jp, rehat_menit: rm, keterangan: ket, statusMode, menit, statusInfo, fotoUrl });
    });
    (scRows || []).forEach(sc => {
      if (String(sc.shift_code || "").trim().toUpperCase() !== "TLT") return;
      const kd = staffIdToCode[normStaffId(sc.staff_id)];
      if (kd && grup[kd]) grup[kd].telat += 1;
    });
    rekapBulanCache = { cabang: c, ym, labelBln, isSkj: isSkjMode, tarif, staffSummary: Object.values(grup), absenRows };
  } catch {}
  renderRekapBulanan();
}

function bukaEditAbsen(staffCode, namaStaf, tanggal, rehatMenit = 0, keterangan = "", statusMode = "tidak_terlambat", branchCode = "") {
  if (!isAdmin) return;
  const bCode = String(branchCode || rekapBulanCache.cabang || "").toUpperCase();
  const allowRehat = bCode === "SKJ";
  editTarget = { staffCode: normCode(staffCode), namaStaf, tanggal: normDate(tanggal), branchCode: bCode, allowRehat };
  $("judulEditAbsen").textContent = `Edit Absen · ${namaStaf || "-"}`;
  $("infoEditAbsen").textContent = `${CAPSUP_CABANG[bCode] || bCode} · Tanggal: ${normDate(tanggal)}`;
  $("editStatusPilihan").value = statusMode || "tidak_terlambat";
  $("wrapEditRehat").style.display = allowRehat ? "block" : "none";
  $("editRehatMenit").value = allowRehat ? Math.max(0, Number(rehatMenit || 0)) : 0;
  $("editKeterangan").value = keterangan || "";
  $("modalEditAbsen").classList.add("open");
  setTimeout(() => $("editKeterangan").focus(), 50);
}

const tutupEditAbsen = () => {
  editTarget = null;
  $("modalEditAbsen").classList.remove("open");
};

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
    p_staff_code: editTarget.staffCode,
    p_attendance_date: editTarget.tanggal,
    p_status_mode: nextStatusMode,
    p_keterangan: nextKet,
    p_rehat_menit: nextRehat
  });
  if (btn) { btn.disabled = false; btn.textContent = "Simpan"; }
  catatAuditEdit("Absensi", key, `${editTarget.namaStaf} · ${nextStatusMode}`);
  if (resRpc?.ok) {
    delete all[key];
    localStorage.setItem(STORAGE_KOREKSI_KEY, JSON.stringify(all));
  } else {
    all[key] = { ...prev, rehat_menit: nextRehat, keterangan: nextKet, status_mode: nextStatusMode };
    localStorage.setItem(STORAGE_KOREKSI_KEY, JSON.stringify(all));
  }
  tutupEditAbsen();
  await muatRekapAdmin();
}

async function hapusEditAbsenAdmin() {
  if (!isAdmin || !editTarget) return;
  const key = `${editTarget.staffCode}_${editTarget.tanggal}`;
  const all = ambilSemuaKoreksi();
  delete all[key];
  localStorage.setItem(STORAGE_KOREKSI_KEY, JSON.stringify(all));
  catatAuditEdit("Absensi", key, `${editTarget.namaStaf} · reset`);
  await rpcAdmin("admin_koreksi_absensi", {
    p_staff_code: editTarget.staffCode,
    p_attendance_date: editTarget.tanggal,
    p_status_mode: "asli",
    p_keterangan: "",
    p_rehat_menit: 0
  });
  tutupEditAbsen();
  await muatRekapAdmin();
}

async function hapusBarisAbsenAdmin(staffCode, namaStaf, tanggal) {
  if (!isAdmin) return;
  const kd = normCode(staffCode);
  const tgl = normDate(tanggal);
  if (!kd || !tgl || !confirm(`Hapus data absensi ${namaStaf || "-"} pada tanggal ${tgl}?`)) return;
  const resRpc = await rpcAdmin("admin_delete_attendance", { p_staff_code: kd, p_attendance_date: tgl });
  catatAuditEdit("Absensi", `${kd}_${tgl}`, `${namaStaf || kd} · hapus`);
  if (resRpc?.ok) {
    setBox("rekapAdminMsg", resRpc.pesan || `Data absen ${namaStaf || "-"} (${tgl}) berhasil dihapus dari database.`, "ok");
  } else {
    tandaiRowDihapusLokal(kd, tgl);
    setBox("rekapAdminMsg", `Data absen ${namaStaf || "-"} (${tgl}) disembunyikan dari rekap.`, "ok");
  }
  await muatRekapAdmin();
}

/* --- RESET PASSWORD CABANG --- */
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
  const data = await rpcAdmin("simpan_user_app", {
    p_username: user,
    p_password: pass,
    p_role: "branch",
    p_branch_code: code
  });
  if (data?.ok) {
    setBox("aksesMsg", data.pesan || `Kredensial ${code} tersimpan.`, "ok");
    if ($("aksesPassInput")) $("aksesPassInput").value = "";
    resetPassInputs();
    perbaruiBadgeCabang();
  } else {
    setBox("aksesMsg", data?.pesan || "Gagal menyimpan kredensial.", "err");
  }
}

/* --- QR CODE & BARCODE --- */
async function buatQrCabang() {
  const b = $("qrCabang").value;
  setTema(b);
  if ($("qrAdminLogoBadge")) $("qrAdminLogoBadge").innerHTML = renderBranchLogoBadge(b);
  if (!mapCabang[b]?.id) await muatCabang();
  const bId = mapCabang[b]?.id || "";
  try {
    const r = await api(`staff?select=staff_code,full_name&is_active=eq.true${bId ? `&branch_id=eq.${bId}` : ""}&order=staff_code.asc`);
    const rows = r.ok ? await r.json() : [];
    const g = $("qrGrid");
    g.innerHTML = "";
    $("qrInfo").textContent = `${rows.length} QR staf · ${CAPSUP_CABANG[b] || b}`;
    rows.forEach((s, i) => {
      const div = document.createElement("div");
      div.className = "qr-item";
      const qBox = document.createElement("div");
      qBox.id = "q-" + i;
      const logoWrap = document.createElement("div");
      logoWrap.style.cssText = "display:flex;justify-content:center;width:100%";
      logoWrap.innerHTML = renderBranchLogoBadge(b);
      const namaEl = document.createElement("div");
      namaEl.style.cssText = "font-weight:700;margin-top:4px";
      namaEl.textContent = s.full_name || "-";
      div.append(logoWrap, namaEl, qBox);
      g.appendChild(div);
      new QRCode(qBox, { text: s.staff_code, width: 128, height: 128 });
    });
  } catch {
    $("qrInfo").textContent = "Gagal memuat daftar QR staf.";
  }
}
