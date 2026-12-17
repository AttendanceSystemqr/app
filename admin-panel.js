/* admin-panel.js - Modul Panel Admin QR Code Attendance System (Versi Lengkap - Sinkron Supabase) */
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
    `<div class="audit-item"><b>${escAttr(it.pelaku)}</b> mengubah | <b>${escAttr(it.target)}</b> | <b>${escAttr(it.detail)}</b> · <span style="color:#64748b">${escAttr(it.waktu)} WIB</span></div>`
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
  if ($("thGridAdmin")) $("thGridAdmin").innerHTML = h;
  if ($("tbGridAdmin")) $("tbGridAdmin").innerHTML = body;
  renderAuditLogJadwal();
}

async function muatSemuaThumbnailRekap() {
  const imgs = Array.from(document.querySelectorAll("#tbSemuaAbsenBulan img[data-foto-raw]"));
  await Promise.all(imgs.map(async img => {
    const signedUrl = await ambilSignedUrlFoto(img.getAttribute("data-foto-raw") || "", 3600);
    if (isSafeUrl(signedUrl)) {
      img.onerror = () => {
        img.style.display = "none";
        if (img.parentElement) img.parentElement.innerHTML = `<span style="color:#e2e8f0;font-size:10px;font-weight:700">Foto</span>`;
      };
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
    if ($("inUser")) $("inUser").value = "";
    if ($("inPass")) $("inPass").value = "";
    if ($("loginErr")) $("loginErr").style.display = "none";
    resetPassInputs();
    if ($("modalLogin")) $("modalLogin").classList.add("open");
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

  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr"].forEach(k => {
    const p = $("a-" + k);
    if (p) p.classList.toggle("active", k === t);
  });

  if ($("adminMenuHub")) $("adminMenuHub").style.display = "none";
  if ($("adminDetailStage")) $("adminDetailStage").style.display = "block";

  const meta = (typeof ADMIN_MENU_META !== "undefined" && ADMIN_MENU_META[t]) || { title: t, desc: "" };
  if ($("adminMenuBannerTitle")) $("adminMenuBannerTitle").textContent = meta.title;
  if ($("adminMenuBannerDesc")) $("adminMenuBannerDesc").textContent = meta.desc;

  if (t === "Jaringan") {
    await muatCabang();
    await refreshIpTerdeteksi();
    await muatDaftarWifiCabang();
  } else if (t === "Jadwal") {
    await onFilterGridAdminChange();
  } else if (t === "Rekap") {
    await muatRekapAdmin();
  } else if (t === "Akses") {
    isiFormKredensialCabang();
  } else if (t === "Qr") {
    await buatQrCabang();
  }
}

/* =========================================================
- 1. MENU JARINGAN & IP
- ========================================================= */
async function togglePublik(bCode, nextAllowPublic) {
  const res = await rpcAdmin("admin_toggle_branch_public_ip", {
    p_branch_code: bCode,
    p_allow_public_ip: Boolean(nextAllowPublic)
  });
  if (res?.ok === false) {
    setBox("modeMsg", res.pesan || "Gagal mengubah mode jaringan.", "err");
    return;
  }
  setBox("modeMsg", `Mode cabang ${bCode} berhasil diubah.`, "ok");
  await muatCabang();
}

async function muatDaftarWifiCabang() {
  try {
    await muatCabang();
    const r = await api("office_networks?select=id,branch_id,wifi_name,public_ip,is_active&order=id.asc", { cache: "no-store" });
    const rows = r.ok ? await r.json() : [];
    daftarWifi = Array.isArray(rows) ? rows : [];

    const sel = $("pilihWifiUpdate");
    if (sel) {
      sel.innerHTML = daftarWifi.map(w => {
        const bCode = kodeCabangDariId(w.branch_id) || "-";
        return `<option value="${escAttr(w.id)}">[${escAttr(bCode)}] ${escAttr(w.wifi_name)} (${escAttr(w.public_ip)})</option>`;
      }).join("") || `<option value="">Belum ada Wi-Fi</option>`;
    }

    const tb = $("tbDaftarWifi");
    if (tb) {
      tb.innerHTML = daftarWifi.map((w, i) => {
        const bCode = kodeCabangDariId(w.branch_id) || "-";
        return `<tr>
          <td>${i + 1}</td>
          <td>${escAttr(bCode)}</td>
          <td>${escAttr(w.wifi_name)}</td>
          <td><span class="pill p-ket-mono">${escAttr(w.public_ip)}</span></td>
          <td><span class="pill ${w.is_active !== false ? "p-on" : "p-off"}">${w.is_active !== false ? "Aktif" : "Nonaktif"}</span></td>
          <td><button type="button" class="btn btn-xs" onclick="hapusWifiItem('${escAttr(w.id)}')">Hapus</button></td>
        </tr>`;
      }).join("") || `<tr><td colspan="6"><span class="pill">Belum ada daftar Wi-Fi.</span></td></tr>`;
    }
  } catch {
    if ($("tbDaftarWifi")) $("tbDaftarWifi").innerHTML = `<tr><td colspan="6"><span class="pill">Gagal memuat daftar Wi-Fi.</span></td></tr>`;
  }
}

function onPilihWifiUpdate() {}

async function perbaruiIpWifiTerpilih() {
  const wifiId = $("pilihWifiUpdate")?.value;
  if (!wifiId) return setBox("wifiMsg", "Pilih Wi-Fi terlebih dahulu.", "err");
  if (!ipPublik) await ambilIp();
  if (!ipPublik) return setBox("wifiMsg", "IP publik tidak terdeteksi.", "err");

  const res = await rpcAdmin("admin_update_wifi_ip", {
    p_wifi_id: wifiId,
    p_public_ip: ipPublik
  });
  if (res?.ok === false) return setBox("wifiMsg", res.pesan || "Gagal update IP Wi-Fi.", "err");
  setBox("wifiMsg", `IP Wi-Fi berhasil diperbarui ke ${ipPublik}.`, "ok");
  await muatDaftarWifiCabang();
}

function toggleFormTambahWifi(forceState) {
  const box = $("formTambahWifiBox");
  if (!box) return;
  const show = typeof forceState === "boolean" ? forceState : box.style.display === "none";
  box.style.display = show ? "block" : "none";
}

async function pakaiIpSekarangKeForm() {
  if (!ipPublik) await ambilIp();
  if ($("wifiIp")) $("wifiIp").value = ipPublik || "";
}

async function simpanWifiBaru() {
  const bCode = $("tambahWifiCabang")?.value || "MMBC-BGR";
  const nama = ($("wifiNama")?.value || "").trim();
  const ip = ($("wifiIp")?.value || "").trim();
  if (!nama || !ip) return setBox("tambahWifiMsg", "Nama Wi-Fi dan Nomor IP wajib diisi.", "err");

  const res = await rpcAdmin("admin_add_office_network", {
    p_branch_code: bCode,
    p_wifi_name: nama,
    p_public_ip: ip
  });
  if (res?.ok === false) return setBox("tambahWifiMsg", res.pesan || "Gagal menambah Wi-Fi.", "err");
  setBox("tambahWifiMsg", `Wi-Fi "${nama}" berhasil ditambahkan.`, "ok");
  if ($("wifiNama")) $("wifiNama").value = "";
  toggleFormTambahWifi(false);
  await muatDaftarWifiCabang();
}

async function hapusWifiItem(wifiId) {
  if (!confirm("Hapus Wi-Fi ini dari daftar?")) return;
  const res = await rpcAdmin("admin_delete_office_network", { p_wifi_id: wifiId });
  if (res?.ok === false) return setBox("tambahWifiMsg", res.pesan || "Gagal menghapus Wi-Fi.", "err");
  setBox("tambahWifiMsg", "Wi-Fi berhasil dihapus.", "ok");
  await muatDaftarWifiCabang();
}

/* =========================================================
- 2. MENU JADWAL BULANAN & KUAS CEPAT (SINKRON SUPABASE)
- ========================================================= */
function renderToolbarKuas(bCode) {
  const bar = $("kuasToolbar");
  if (!bar) return;
  const opts = getShiftOptionsByBranch(bCode);
  bar.innerHTML = `<span class="kuas-label">Kuas Cepat:</span>` +
    `<button type="button" class="kuas-btn kuas-normal ${kuasAktif === "" ? "active" : ""}" onclick="pilihKuas('')">Normal (Klik)</button>` +
    opts.map(code => {
      const low = code.toLowerCase();
      const extraCls = low === "off" ? "k-off" : (low === "cuti" ? "k-cuti" : (low === "m" ? "k-m" : (low === "l" ? "k-l" : "")));
      return `<button type="button" class="kuas-btn ${extraCls} ${kuasAktif === code ? "active" : ""}" onclick="pilihKuas('${escAttr(code)}')">${escAttr(code)}</button>`;
    }).join("");
  if ($("wrapGridAdmin")) $("wrapGridAdmin").classList.toggle("grid-paint-mode", Boolean(kuasAktif));
}

function pilihKuas(val) {
  kuasAktif = val || "";
  renderToolbarKuas(gridAdminCache.branch || $("gridCabang")?.value || "MMBC-BGR");
}

async function onFilterGridAdminChange() {
  const bCode = $("gridCabang")?.value || "MMBC-BGR";
  const ym = $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  if ($("gridAdminLogoBadge")) $("gridAdminLogoBadge").innerHTML = renderBranchLogoBadge(bCode);
  renderToolbarKuas(bCode);
  const data = await ambilGrid(bCode, ym);
  gridAdminCache = { ...data, branch: bCode, ym };
  refreshGridAdminView(bCode);
}

function mulaiDragSel(staffId, tglKey, pillEl, ev) {
  if (!kuasAktif) return;
  if (ev) ev.preventDefault();
  isDraggingKuas = true;
  pendingPaintMap = {};
  masukDragSel(staffId, tglKey, pillEl);
}

function masukDragSel(staffId, tglKey, pillEl) {
  if (!isDraggingKuas || !kuasAktif) return;
  const sid = normStaffId(staffId);
  const tgl = toYmd(tglKey) || tglKey;
  const key = `${sid}__${tgl}`;
  pendingPaintMap[key] = { staff_id: staffId, work_date: tgl, shift_code: kuasAktif };
  if (pillEl) {
    pillEl.textContent = kuasAktif;
    pillEl.className = `pill ${getShiftPillClass(kuasAktif)} paint-pending`;
  }
}

async function selesaiDragSel() {
  isDraggingKuas = false;
  const entries = Object.values(pendingPaintMap);
  pendingPaintMap = {};
  if (!entries.length || isSavingGrid) return;
  await simpanBatchJadwal(entries);
}

async function klikSel(staffId, tglKey, currentVal) {
  if (kuasAktif) return;
  const opts = getShiftOptionsByBranch(gridAdminCache.branch || "MMBC-BGR");
  const tgl = toYmd(tglKey) || tglKey;
  const baru = prompt(`Ubah shift tanggal ${tgl}\nPilihan: ${opts.join(", ")}`, currentVal === "-" ? "" : currentVal);
  if (baru === null) return;
  const val = baru.trim();
  if (!val) return;
  await simpanBatchJadwal([{ staff_id: staffId, work_date: tgl, shift_code: val }]);
}

async function simpanBatchJadwal(entries) {
  if (!entries.length) return;
  isSavingGrid = true;
  const normalizedEntries = entries.map(e => ({
    staff_id: String(e.staff_id || "").trim(),
    work_date: toYmd(e.work_date) || String(e.work_date || "").trim(),
    shift_code: String(e.shift_code || "").trim()
  })).filter(e => e.staff_id && e.work_date && e.shift_code);

  if (!normalizedEntries.length) {
    isSavingGrid = false;
    return;
  }

  setBox("gridMsg", `Menyimpan ${normalizedEntries.length} perubahan jadwal ke Supabase...`, "");
  try {
    let tersimpan = false;
    let pesanError = "";

    // 1. Simpan lewat RPC admin terlebih dahulu
    try {
      const res = await rpcAdmin("admin_upsert_schedules", { p_rows: normalizedEntries });
      if (res && res.ok === false) {
        pesanError = res.pesan || "RPC menolak penyimpanan jadwal.";
      } else {
        tersimpan = true;
      }
    } catch (err) {
      pesanError = err?.message || "Gagal memanggil RPC.";
    }

    // 2. Fallback langsung upsert ke tabel schedules jika RPC gagal
    if (!tersimpan) {
      const directRes = await api("schedules?on_conflict=staff_id,work_date", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Prefer": "resolution=merge-duplicates,return=representation"
        },
        body: JSON.stringify(normalizedEntries)
      });
      if (directRes.ok) {
        tersimpan = true;
        pesanError = "";
      } else {
        pesanError = `HTTP ${directRes.status}: ${await directRes.text().catch(() => "Gagal simpan ke Supabase")}`;
      }
    }

    if (!tersimpan) {
      setBox("gridMsg", `Gagal menyimpan ke Supabase: ${pesanError}`, "err");
      await onFilterGridAdminChange();
      return;
    }

    // 3. Perbarui cache lokal + catat log audit
    normalizedEntries.forEach(item => {
      const sid = normStaffId(item.staff_id);
      (gridAdminCache.map[sid] ||= {})[item.work_date] = item.shift_code;
    });
    // Cari nama staf dari cache berdasarkan staff_id
    const getNamaStaf = (sid) => {
      const hit = (gridAdminCache.staff || []).find(s => normStaffId(s.id) === normStaffId(sid));
      return hit ? hit.full_name : sid;
    };

    if (normalizedEntries.length === 1) {
      const e = normalizedEntries[0];
      catatAuditEdit(
        "Jadwal",
        `${getNamaStaf(e.staff_id)} | Tanggal ${e.work_date}`,
        e.shift_code
      );
    } else {
      const ringkasan = normalizedEntries.slice(0, 3).map(e =>
        `${getNamaStaf(e.staff_id)} (${e.work_date}: ${e.shift_code})`
      ).join(", ");
      const sisa = normalizedEntries.length > 3 ? ` +${normalizedEntries.length - 3} lainnya` : "";
      catatAuditEdit(
        "Jadwal",
        `${gridAdminCache.branch} (${normalizedEntries.length} sel)`,
        `${ringkasan}${sisa}`
      );
    }

    // 4. Tarik ulang langsung dari Supabase agar tampilan 100% sama dengan database
    await onFilterGridAdminChange();
    setBox("gridMsg", `${normalizedEntries.length} jadwal berhasil disimpan permanen ke Supabase.`, "ok");
  } catch (err) {
    setBox("gridMsg", `Terjadi kesalahan jaringan saat menyimpan jadwal: ${err?.message || ""}`, "err");
  } finally {
    isSavingGrid = false;
  }
}

async function isiDefaultBulan() {
  const bCode = $("gridCabang")?.value || "MMBC-BGR";
  const ym = $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  if (!confirm(`Isi jadwal default sebulan untuk ${bCode} (${namaBulanYm(ym)})?`)) return;

  backupJadwalBulan = JSON.parse(JSON.stringify(gridAdminCache.map || {}));
  if ($("btnUndoDefaultBulan")) $("btnUndoDefaultBulan").style.display = "inline-flex";

  const entries = [];
  (gridAdminCache.staff || []).forEach((s, idx) => {
    for (let d = 1; d <= gridAdminCache.days; d++) {
      const tglKey = `${gridAdminCache.y}-${String(gridAdminCache.m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const w = new Date(`${tglKey}T00:00:00`).getDay();
      let code = "S1";
      if (bCode === "SKJ") code = "On";
      else if (bCode === "MMBC-PDG") code = tentukanShiftDefaultPdg(s, idx);
      else if (w === 0) code = "Off";
      entries.push({ staff_id: s.id, work_date: tglKey, shift_code: code });
    }
  });
  await simpanBatchJadwal(entries);
}

async function kembalikanJadwalSebelumnya() {
  if (!backupJadwalBulan) return;
  const entries = [];
  Object.entries(backupJadwalBulan).forEach(([sid, dates]) => {
    Object.entries(dates || {}).forEach(([tgl, code]) => {
      if (code && code !== "-") entries.push({ staff_id: sid, work_date: tgl, shift_code: code });
    });
  });
  if (entries.length) await simpanBatchJadwal(entries);
  backupJadwalBulan = null;
  if ($("btnUndoDefaultBulan")) $("btnUndoDefaultBulan").style.display = "none";
}

/* =========================================================
- 3. MENU REKAP & JAM KERJA
- ========================================================= */
async function muatRekapAdmin() {
  const bCode = $("fCabang")?.value || "MMBC-BGR";
  const ym = $("fBulanSelect")?.value || BULAN_MULAI_DROPDOWN;
  const isSkj = isSkjCode(bCode);
  if ($("wrapTarifJam")) $("wrapTarifJam").style.display = isSkj ? "inline-flex" : "none";
  const tarif = Number($("tarifPerJam")?.value || 0);

  const [y, m] = ym.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const d1 = `${y}-${String(m).padStart(2, "0")}-01`;
  const d2 = `${y}-${String(m).padStart(2, "0")}-${String(days).padStart(2, "0")}`;

  setBox("rekapAdminMsg", "Memuat data rekap...", "");
  try {
    await muatCabang();
    const bId = mapCabang[bCode]?.id || "";
    const [stRes, rkRes] = await Promise.all([
      api(`staff?select=id,staff_code,full_name&is_active=eq.true${bId ? `&branch_id=eq.${bId}` : ""}&order=staff_code.asc`),
      api(`v_rekap_absensi?tanggal=gte.${d1}&tanggal=lte.${d2}&order=tanggal.asc`, { cache: "no-store" })
    ]);
    const staff = urutkanStafCabang(stRes.ok ? await stRes.json() : [], bCode);
    const allRk = rkRes.ok ? await rkRes.json() : [];

    const validCodes = new Set(staff.map(s => normCode(s.staff_code)));
    const absenRows = (Array.isArray(allRk) ? allRk : []).filter(x => {
      const kd = normCode(x.id_staf || x.staff_code);
      const tg = toYmd(x.tanggal || x.attendance_date);
      if (isRowDihapusLokal(kd, tg)) return false;
      return validCodes.size ? validCodes.has(kd) : cocokCabang(x, bCode);
    });

    const summaryMap = {};
    staff.forEach(s => {
      summaryMap[normCode(s.staff_code)] = { code: s.staff_code, name: s.full_name, hadir: 0, telat: 0, menit: 0 };
    });
    absenRows.forEach(r => {
      const kd = normCode(r.id_staf || r.staff_code);
      if (!summaryMap[kd]) return;
      const jm = fmtJamMenit(r.jam_masuk), jp = fmtJamMenit(r.jam_pulang);
      if (isHadirSahRow(r.jam_masuk, r.status_shift)) summaryMap[kd].hadir += 1;
      if (String(r.status_shift || "").toLowerCase().includes("terlambat")) summaryMap[kd].telat += 1;
      summaryMap[kd].menit += hitungMenitKerja(jm === "-" ? "" : jm, jp === "-" ? "" : jp, r.rehat_menit || 0);
    });

    rekapBulanCache = { cabang: bCode, ym, labelBln: namaBulanYm(ym), isSkj, tarif, staffSummary: Object.values(summaryMap), absenRows };
    if ($("rekapAdminMsg")) $("rekapAdminMsg").style.display = "none";
    renderRekapBulanan();
  } catch {
    setBox("rekapAdminMsg", "Gagal memuat rekap bulanan.", "err");
  }
}

function renderRekapBulanan() {
  const q = ($("cariRekapInput")?.value || "").trim().toLowerCase();
  const { staffSummary, absenRows, isSkj, tarif, labelBln } = rekapBulanCache;
  const fSum = staffSummary.filter(s => !q || String(s.name || "").toLowerCase().includes(q));
  const fRows = absenRows.filter(r => !q || String(r.nama_staf || r.full_name || "").toLowerCase().includes(q));

  if ($("thRekapPerStaf")) {
    $("thRekapPerStaf").innerHTML = `<tr><th>No</th><th class="sticky-n">Nama Staf</th><th>Hadir</th><th>Telat</th><th>Total Jam</th>${isSkj ? "<th>Estimasi Upah</th>" : ""}</tr>`;
  }
  if ($("tbRekapPerStaf")) {
    $("tbRekapPerStaf").innerHTML = fSum.map((s, i) => `<tr>
      <td>${i + 1}</td>
      <td class="sticky-n">${escAttr(s.name)}</td>
      <td>${s.hadir}</td>
      <td>${s.telat}</td>
      <td>${fmtDurasi(s.menit)}</td>
      ${isSkj ? `<td>${rp((s.menit / 60) * tarif)}</td>` : ""}
    </tr>`).join("") || `<tr><td colspan="${isSkj ? 6 : 5}"><span class="pill">Tidak ada data.</span></td></tr>`;
  }
  if ($("infoRingkasanBulan")) $("infoRingkasanBulan").textContent = `${labelBln} · ${fSum.length} staf`;
  if ($("infoJumlahAbsenBulan")) $("infoJumlahAbsenBulan").textContent = `${fRows.length} baris log`;

  if ($("tbSemuaAbsenBulan")) {
    $("tbSemuaAbsenBulan").innerHTML = fRows.map((r, i) => {
      const kd = normCode(r.id_staf || r.staff_code);
      const tg = toYmd(r.tanggal || r.attendance_date);
      const jm = fmtJamMenit(r.jam_masuk), jp = fmtJamMenit(r.jam_pulang);
      const dur = fmtDurasi(hitungMenitKerja(jm === "-" ? "" : jm, jp === "-" ? "" : jp, r.rehat_menit || 0));
      const foto = ambilFotoRow(r);
      return `<tr>
        <td>${i + 1}</td>
        <td>${escAttr(tg)}</td>
        <td class="sticky-n">${escAttr(r.nama_staf || r.full_name || "-")}</td>
        <td>${escAttr(jm)}</td>
        <td>${escAttr(jp)}</td>
        <td>${escAttr(dur)}</td>
        <td><span class="pill">${escAttr(r.status_shift || "-")}</span></td>
        <td>${escAttr(r.keterangan || "-")}</td>
        <td>${escAttr(getEditorAbsenLabel(kd, tg))}</td>
        <td>${renderFotoAdminCell(foto, r.nama_staf || r.full_name, tg)}</td>
        <td><button type="button" class="btn btn-xs" onclick="bukaEditAbsen('${escAttr(kd)}','${escAttr(tg)}','${escAttr(r.nama_staf || r.full_name || "")}')">Edit</button></td>
        <td><button type="button" class="btn btn-xs" onclick="hapusAbsenTesting('${escAttr(kd)}','${escAttr(tg)}')">Hapus</button></td>
      </tr>`;
    }).join("") || `<tr><td colspan="12"><span class="pill">Belum ada absensi pada bulan ini.</span></td></tr>`;
    muatSemuaThumbnailRekap();
  }
}

function exportExcelRekapBulanan() {
  const { cabang: bCode, ym, staffSummary } = rekapBulanCache;
  let csv = "No,Kode,Nama Staf,Hadir,Telat,Total Menit\n";
  staffSummary.forEach((s, i) => {
    csv += `${i + 1},"${s.code}","${s.name}",${s.hadir},${s.telat},${s.menit}\n`;
  });
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `Rekap_${bCode}_${ym}.csv`;
  a.click();
}

function bukaEditAbsen(kd, tg, nama) {
  editTarget = { code: kd, date: tg, nama };
  if ($("judulEditAbsen")) $("judulEditAbsen").textContent = `Edit Absensi · ${nama || kd}`;
  if ($("infoEditAbsen")) $("infoEditAbsen").textContent = `Tanggal: ${tg}`;
  if ($("editKeterangan")) $("editKeterangan").value = "";
  if ($("modalEditAbsen")) $("modalEditAbsen").classList.add("open");
}

function tutupEditAbsen() {
  editTarget = null;
  if ($("modalEditAbsen")) $("modalEditAbsen").classList.remove("open");
}

async function simpanEditAbsenAdmin() {
  if (!editTarget) return;
  const statusMode = $("editStatusPilihan")?.value || "asli";
  const ket = ($("editKeterangan")?.value || "").trim();
  const kor = ambilSemuaKoreksi();
  kor[`${normCode(editTarget.code)}_${normDate(editTarget.date)}`] = { status_mode: statusMode, keterangan: ket };
  try { localStorage.setItem(STORAGE_KOREKSI_KEY, JSON.stringify(kor)); } catch {}
  catatAuditEdit("Absensi", `${normCode(editTarget.code)}_${normDate(editTarget.date)}`, `${statusMode} ${ket}`);
  tutupEditAbsen();
  renderRekapBulanan();
}

function hapusEditAbsenAdmin() {
  if (!editTarget) return;
  const kor = ambilSemuaKoreksi();
  delete kor[`${normCode(editTarget.code)}_${normDate(editTarget.date)}`];
  try { localStorage.setItem(STORAGE_KOREKSI_KEY, JSON.stringify(kor)); } catch {}
  tutupEditAbsen();
  renderRekapBulanan();
}

function hapusAbsenTesting(kd, tg) {
  if (!confirm(`Sembunyikan/hapus baris absen ${kd} tanggal ${tg}?`)) return;
  tandaiRowDihapusLokal(kd, tg);
  renderRekapBulanan();
}

/* =========================================================
- 4. MENU RESET PASSWORD CABANG
- ========================================================= */
function isiFormKredensialCabang() {
  const bCode = $("aksesCabangSelect")?.value || "MMBC-BGR";
  const defaultMap = { "MMBC-BGR": "bogor", "SKJ": "skj", "MMBC-PDG": "padang" };
  if ($("aksesUserInput")) $("aksesUserInput").value = defaultMap[bCode] || "";
  if ($("aksesPassInput")) $("aksesPassInput").value = "";
}

async function simpanKredensialCabang() {
  const bCode = $("aksesCabangSelect")?.value || "MMBC-BGR";
  const u = ($("aksesUserInput")?.value || "").trim();
  const p = $("aksesPassInput")?.value || "";
  if (!u) return setBox("aksesMsg", "Username wajib diisi.", "err");

  const res = await rpcAdmin("admin_update_branch_credentials", {
    p_branch_code: bCode,
    p_username: u,
    p_password: p || null
  });
  if (res?.ok === false) return setBox("aksesMsg", res.pesan || "Gagal memperbarui kredensial cabang.", "err");
  setBox("aksesMsg", `Kredensial cabang ${bCode} berhasil disimpan.`, "ok");
  if ($("aksesPassInput")) $("aksesPassInput").value = "";
}

/* =========================================================
- 5. MENU QR CODE & BARCODE
- ========================================================= */
async function buatQrCabang() {
  const bCode = $("qrCabang")?.value || "MMBC-BGR";
  if ($("qrAdminLogoBadge")) $("qrAdminLogoBadge").innerHTML = renderBranchLogoBadge(bCode);
  const grid = $("qrGrid");
  if (!grid) return;
  grid.innerHTML = `<span class="pill">Memuat QR staf...</span>`;

  await muatCabang();
  const bId = mapCabang[bCode]?.id || "";
  const r = await api(`staff?select=staff_code,full_name&is_active=eq.true${bId ? `&branch_id=eq.${bId}` : ""}&order=staff_code.asc`);
  const rows = urutkanStafCabang(r.ok ? await r.json() : [], bCode);
  if ($("qrInfo")) $("qrInfo").textContent = `Total ${rows.length} staf aktif (${bCode}).`;
  grid.innerHTML = "";
  rows.forEach(s => {
    const item = document.createElement("div");
    item.className = "qr-item";
    item.innerHTML = `<div style="font-weight:700;font-size:12px">${escAttr(s.full_name)}</div><div class="qr-box"></div><div style="font-size:11px;color:#475569">${escAttr(s.staff_code)}</div>`;
    grid.appendChild(item);
    if (typeof QRCode !== "undefined") {
      new QRCode(item.querySelector(".qr-box"), { text: s.staff_code, width: 120, height: 120 });
    }
  });
}
