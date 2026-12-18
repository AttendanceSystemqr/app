/* =========================================================
   admin-panel.js
   Terintegrasi dengan index.html (QR Code Attendance System)
   ========================================================= */

function keAdmin() {
  if (isAdmin && adminSession?.username && adminSession?.password) {
    tampilkanPanelAdmin();
    return;
  }
  const saved = muatSesiAdminMemori();
  if (saved?.username && saved?.password) {
    isAdmin = true;
    adminSession = saved;
    tampilkanPanelAdmin();
    return;
  }
  $("inUser").value = "";
  $("inPass").value = "";
  $("loginErr").style.display = "none";
  resetPassInputs();
  $("modalLogin").classList.add("open");
  setTimeout(() => $("inUser").focus(), 50);
}

async function loginAdmin() {
  const u = ($("inUser").value || "").trim();
  const p = $("inPass").value || "";
  const errEl = $("loginErr");
  errEl.style.display = "none";

  if (!u || !p) {
    errEl.style.display = "block";
    errEl.textContent = "Username dan password wajib diisi.";
    return;
  }

  const data = await panggilRpcPublik("verifikasi_login_app", {
    p_username: u,
    p_password: p,
    p_scope: "admin"
  });

  if (data?.ok) {
    isAdmin = true;
    simpanSesiAdminMemori(data.username || u, p, data.role || "");
    tutupLogin();
    perbaruiBadgeCabang();
    tampilkanPanelAdmin();
  } else {
    errEl.style.display = "block";
    errEl.textContent = data?.pesan || "Username atau password admin salah.";
  }
}

function terapkanHakAksesUiAdmin() {
  const penuh = punyaAksesPenuhAdmin();
  const infoEl = $("infoHakAksesAdmin");
  if (infoEl) {
    const uname = adminSession?.username || "admin";
    infoEl.textContent = penuh
      ? `Hak akses penuh (${uname})`
      : `Hak akses terbatas: Jaringan & IP (${uname})`;
  }

  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr", "Storage"].forEach(k => {
    const card = $(`admCard-${k}`); if (!card) return; const boleh = bolehAksesMenuAdmin(k); card.classList.toggle("locked-menu", !boleh); card.disabled = !boleh; }); }  function tampilkanPanelAdmin() { showScr("scrAdmin"); terapkanHakAksesUiAdmin(); kembaliKeMenuAdmin(); }  function kembaliKeMenuAdmin() { if ($("adminMenuHub")) $("adminMenuHub").style.display = "block"; if ($("adminDetailStage")) $("adminDetailStage").style.display = "none"; ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr", "Storage"].forEach(k => { $(`a-${k}`)?.classList.remove("active");
  });
}

async function bukaMenuAdmin(menuKey) {
  if (!bolehAksesMenuAdmin(menuKey)) {
    alert("Akun ini hanya memiliki akses ke menu Jaringan & IP.");
    return;
  }

  if ($("adminMenuHub")) $("adminMenuHub").style.display = "none";
  if ($("adminDetailStage")) $("adminDetailStage").style.display = "block";

  ["Jaringan", "Jadwal", "Rekap", "Akses", "Qr", "Storage"].forEach(k => {
    $(`a-${k}`)?.classList.toggle("active", k === menuKey); });  const meta = ADMIN_MENU_META[menuKey] \vert{}\vert{} { title: menuKey, desc: "" }; if ($("adminMenuBannerTitle")) $("adminMenuBannerTitle").textContent = meta.title; if ($("adminMenuBannerDesc")) $("adminMenuBannerDesc").textContent = meta.desc;  if (menuKey === "Jaringan") { await muatCabang(); await refreshIpTerdeteksi(); await muatDaftarWifiCabang(); } else if (menuKey === "Jadwal") { isiSelectBulan("blnAdminSelect", $("blnAdminSelect")?.value \vert{}\vert{} BULAN_MULAI_DROPDOWN); renderKuasToolbar(); await onFilterGridAdminChange(); } else if (menuKey === "Rekap") { isiSelectBulan("fBulanSelect", $("fBulanSelect")?.value \vert{}\vert{} BULAN_MULAI_DROPDOWN); await muatRekapAdmin(); } else if (menuKey === "Akses") { await isiFormKredensialCabang(); } else if (menuKey === "Qr") { await buatQrCabang(); } else if (menuKey === "Storage") { await muatStatusStorage(); } }  /* ========================================================= 1. JARINGAN & IP ========================================================= */ async function togglePublik(bCode, nextAllowPublic) { const res = await rpcAdmin("admin_toggle_public_ip", { p_branch_code: bCode, p_allow_public_ip: Boolean(nextAllowPublic) }); if (res?.ok === false) { try { const r = await api(`branches?code=eq.${encodeURIComponent(bCode)}`, {
        method: "PATCH",
        body: JSON.stringify({ allow_public_ip: Boolean(nextAllowPublic) })
      });
      if (!r.ok) return setBox("modeMsg", res.pesan || "Gagal mengubah mode jaringan.", "err");
    } catch {
      return setBox("modeMsg", res.pesan || "Gagal mengubah mode jaringan.", "err");
    }
  }
  setBox("modeMsg", `Mode ${bCode} berhasil diubah ke${nextAllowPublic ? "Mode Publik" : "Kunci IP Kantor"}.`, "ok");
  await muatCabang();
}

async function muatDaftarWifiCabang() {
  try {
    if (!Object.keys(mapCabang).length) await muatCabang();
    const r = await api("office_networks?select=id,branch_id,wifi_name,public_ip,is_active&order=wifi_name.asc", { cache: "no-store" });
    const rows = r.ok ? await r.json() : [];
    daftarWifi = Array.isArray(rows) ? rows : [];

    const sel = $("pilihWifiUpdate");
    if (sel) {
      sel.innerHTML = daftarWifi.length
        ? daftarWifi.map(w => {
            const bCode = kodeCabangDariId(w.branch_id) || "-";
            return `<option value="${escAttr(w.id)}">${escAttr(w.wifi_name)} (${escAttr(bCode)}) —${escAttr(w.public_ip)}</option>`;
          }).join("")
        : `<option value="">Belum ada daftar Wi-Fi</option>`;
    }

    const tb = $("tbDaftarWifi");
    if (tb) {
      tb.innerHTML = daftarWifi.length
        ? daftarWifi.map((w, idx) => {
            const bCode = kodeCabangDariId(w.branch_id) || "-";
            const aktif = w.is_active !== false;
            return `<tr>
              <td class="sticky-no">${idx + 1}</td>
              <td><span class="pill p-s">${escAttr(bCode)}</span></td>
              <td style="text-align:left;font-weight:600">${escAttr(w.wifi_name || "-")}</td>
              <td><span class="pill p-s">${escAttr(w.public_ip || "-")}</span></td>
              <td><span class="pill p-s">${aktif ? "Aktif" : "Nonaktif"}</span></td>
              <td>
                <div class="flex-row" style="justify-content:center">
                  <button type="button" class="btn btn-xs" onclick="pakaiIpSekarangUntukWifi('${escAttr(w.id)}')">Set IP Ini</button>
                  <button type="button" class="btn btn-xs" onclick="hapusWifiItem('${escAttr(w.id)}','${escAttr(w.wifi_name || "")}')">Hapus</button>
                </div>
              </td>
            </tr>`;
          }).join("")
        : `<tr><td colspan="6"><span class="pill p-s">Belum ada Wi-Fi terdaftar.</span></td></tr>`;
    }
  } catch {
    if ($("tbDaftarWifi")) {
      $("tbDaftarWifi").innerHTML = `<tr><td colspan="6"><span class="pill p-s">Gagal memuat daftar Wi-Fi.</span></td></tr>`;
    }
  }
}

function onPilihWifiUpdate() {
  // Placeholder hook jika ingin menampilkan detail tambahan saat dropdown berubah
}

async function perbaruiIpWifiTerpilih() {
  const wifiId = $("pilihWifiUpdate")?.value;
  if (!wifiId) return setBox("wifiMsg", "Pilih Wi-Fi terlebih dahulu.", "err");
  if (!ipPublik) await ambilIp();
  if (!ipPublik) return setBox("wifiMsg", "IP publik belum terdeteksi. Klik Cek Ulang IP.", "err");
  await updateIpWifiById(wifiId, ipPublik);
}

async function pakaiIpSekarangUntukWifi(wifiId) {
  if (!ipPublik) await ambilIp();
  if (!ipPublik) return setBox("wifiMsg", "IP publik belum terdeteksi.", "err");
  await updateIpWifiById(wifiId, ipPublik);
}

async function updateIpWifiById(wifiId, newIp) {
  const res = await rpcAdmin("admin_update_wifi_ip", {
    p_wifi_id: wifiId,
    p_public_ip: newIp
  });
  if (res?.ok === false) {
    try {
      const r = await api(`office_networks?id=eq.${encodeURIComponent(wifiId)}`, {
        method: "PATCH",
        body: JSON.stringify({ public_ip: newIp, is_active: true })
      });
      if (!r.ok) return setBox("wifiMsg", res.pesan || "Gagal memperbarui IP Wi-Fi.", "err");
    } catch {
      return setBox("wifiMsg", res.pesan || "Gagal memperbarui IP Wi-Fi.", "err");
    }
  }
  setBox("wifiMsg", `IP Wi-Fi berhasil diperbarui menjadi ${newIp}.`, "ok");
  await muatDaftarWifiCabang();
}

function toggleFormTambahWifi(forceState) {
  const box = $("formTambahWifiBox");
  if (!box) return;
  const show = typeof forceState === "boolean" ? forceState : box.style.display === "none";
  box.style.display = show ? "block" : "none";
  if (show && $("wifiIp") && !$("wifiIp").value && ipPublik) {
    $("wifiIp").value = ipPublik;
  }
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

  if (!mapCabang[bCode]?.id) await muatCabang();
  const branchId = mapCabang[bCode]?.id;
  if (!branchId) return setBox("tambahWifiMsg", `Branch ID untuk ${bCode} tidak ditemukan.`, "err");

  try {
    const r = await api("office_networks", {
      method: "POST",
      body: JSON.stringify({ branch_id: branchId, wifi_name: nama, public_ip: ip, is_active: true })
    });
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      return setBox("tambahWifiMsg", e.message || "Gagal menambah Wi-Fi baru.", "err");
    }
    setBox("tambahWifiMsg", `Wi-Fi "${nama}" (${ip}) berhasil ditambahkan.`, "ok");
    if ($("wifiNama")) $("wifiNama").value = "";
    if ($("wifiIp")) $("wifiIp").value = "";
    toggleFormTambahWifi(false);
    await muatDaftarWifiCabang();
  } catch {
    setBox("tambahWifiMsg", "Kesalahan jaringan saat menyimpan Wi-Fi.", "err");
  }
}

async function hapusWifiItem(wifiId, nama) {
  if (!confirm(`Hapus Wi-Fi "${nama || wifiId}"?`)) return;
  try {
    const r = await api(`office_networks?id=eq.${encodeURIComponent(wifiId)}`, { method: "DELETE" }); if (!r.ok) return setBox("wifiMsg", "Gagal menghapus Wi-Fi.", "err"); setBox("wifiMsg", `Wi-Fi "${nama}" berhasil dihapus.`, "ok");
    await muatDaftarWifiCabang();
  } catch {
    setBox("wifiMsg", "Kesalahan jaringan saat menghapus Wi-Fi.", "err");
  }
}

/* =========================================================
2. JADWAL BULANAN (ADMIN + KUAS DRAG + AUTO SALDO CUTI/TELAT)
   ========================================================= */
const isCutiCode = c => ["CUTI", "CN"].includes(String(c || "").toUpperCase());
const isTelatCode = c => String(c || "").toUpperCase() === "TLT";

async function sesuaikanSaldoStaf(staffId, oldCode, newCode) {
  let deltaCuti = 0;
  let deltaTelat = 0;

  if (!isCutiCode(oldCode) && isCutiCode(newCode)) deltaCuti = -1;
  else if (isCutiCode(oldCode) && !isCutiCode(newCode)) deltaCuti = 1;

  if (!isTelatCode(oldCode) && isTelatCode(newCode)) deltaTelat = 1;
  else if (isTelatCode(oldCode) && !isTelatCode(newCode)) deltaTelat = -1;

  if (!deltaCuti && !deltaTelat) return;

  const sid = normStaffId(staffId);
  const st = (gridAdminCache.staff || []).find(x => normStaffId(x.id) === sid);
  if (!st) return;

  const nextCuti = Math.max(0, Number(st.leave_balance ?? 0) + deltaCuti);
  const nextTelat = Math.max(0, Number(st.late_balance ?? 0) + deltaTelat);

  const r = await api(`staff?id=eq.${encodeURIComponent(staffId)}`, {
    method: "PATCH",
    body: JSON.stringify({ leave_balance: nextCuti, late_balance: nextTelat })
  });
  if (r.ok) {
    st.leave_balance = nextCuti;
    st.late_balance = nextTelat;
  }
}

function catatAuditJadwal(teks) {
  try {
    const list = JSON.parse(sessionStorage.getItem(AUDIT_LOG_KEY) || "[]");
    list.unshift({ t: waktuWibSingkat(), u: getPelakuEdit(), m: teks });
    sessionStorage.setItem(AUDIT_LOG_KEY, JSON.stringify(list.slice(0, 15)));
  } catch {}
  renderAuditLogJadwal();
}

function renderAuditLogJadwal() {
  const el = $("logPerubahanJadwal");
  if (!el) return;
  let list = [];
  try { list = JSON.parse(sessionStorage.getItem(AUDIT_LOG_KEY) || "[]"); } catch {}
  if (!list.length) {
    el.innerHTML = `<b>Log Perubahan Jadwal:</b> Belum ada perubahan tercatat pada sesi ini.`;
    return;
  }
  el.innerHTML = `<b>Log Perubahan Jadwal:</b>` + list.map(item =>
    `<div class="audit-item"><b>${escAttr(item.t)}</b> · <i>${escAttr(item.u)}</i>:${escAttr(item.m)}</div>`
  ).join("");
}

function renderKuasToolbar() {
  const wrap = $("kuasToolbar");
  if (!wrap) return;
  const bCode = $("gridCabang")?.value || "MMBC-BGR";
  const opts = getShiftOptionsByBranch(bCode);

  const btnCls = code => {
    const up = code.toUpperCase();
    if (up === "OFF" || up === "TLT") return "kuas-btn k-off";
    if (up === "CUTI" || up === "CN") return "kuas-btn k-cuti";
    if (up === "M") return "kuas-btn k-m";
    if (up === "L") return "kuas-btn k-l";
    return "kuas-btn";
  };

  wrap.innerHTML = `<span class="kuas-label">Kuas Cepat:</span>
    <button type="button" class="kuas-btn kuas-normal ${kuasAktif === "" ? "active" : ""}" onclick="setKuasJadwal('')">Mode Klik</button>` +
    opts.map(o => `<button type="button" class="${btnCls(o)}${kuasAktif === o ? "active" : ""}" onclick="setKuasJadwal('${escAttr(o)}')">${escAttr(o)}</button>`).join("");

  $("wrapGridAdmin")?.classList.toggle("grid-paint-mode", Boolean(kuasAktif));
}

function setKuasJadwal(code) {
  kuasAktif = code || "";
  renderKuasToolbar();
}

async function onFilterGridAdminChange() {
  const bCode = $("gridCabang")?.value || "MMBC-BGR";
  const ym = $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  if ($("gridAdminLogoBadge")) $("gridAdminLogoBadge").innerHTML = renderBranchLogoBadge(bCode);
  renderKuasToolbar();

  const data = await ambilGrid(bCode, ym);
  gridAdminCache = { branch: bCode, ym, ...data };
  const { h, body } = renderGridHtml(data, true, bCode, "");
  if ($("thGridAdmin")) $("thGridAdmin").innerHTML = h;
  if ($("tbGridAdmin")) $("tbGridAdmin").innerHTML = body || `<tr><td colspan="${data.days + 5}"><span class="pill p-s">Belum ada staf aktif di cabang ${escAttr(bCode)}.</span></td></tr>`;
}

async function simpanSelJadwal(staffId, workDate, shiftCode) {
  const r = await api("schedules?on_conflict=staff_id,work_date", {
    method: "POST",
    headers: { ...hPost, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ staff_id: staffId, work_date: workDate, shift_code: shiftCode }])
  });
  return r.ok;
}

async function klikSel(staffId, workDate, currentCode) {
  if (kuasAktif) return; // ditangani oleh drag/mousedown
  const bCode = gridAdminCache.branch || $("gridCabang")?.value || "MMBC-BGR";
  const opts = getShiftOptionsByBranch(bCode);
  const idx = opts.findIndex(x => x.toUpperCase() === String(currentCode || "").toUpperCase());
  const next = opts[(idx + 1) % opts.length];
  const ok = await simpanSelJadwal(staffId, workDate, next);
  if (!ok) return setBox("gridMsg", "Gagal menyimpan perubahan jadwal.", "err");

  await sesuaikanSaldoStaf(staffId, currentCode, next);

  const sid = normStaffId(staffId);
  (gridAdminCache.map[sid] ||= {})[workDate] = next;
  catatAuditJadwal(`${workDate} diubah ke${next}`);
  await onFilterGridAdminChange();
}

function mulaiDragSel(staffId, workDate, pillEl, ev) {
  if (!kuasAktif || ev.button !== 0) return;
  ev.preventDefault();
  isDraggingKuas = true;
  pendingPaintMap = {};
  tandaiPaintSel(staffId, workDate, pillEl);
}

function masukDragSel(staffId, workDate, pillEl) {
  if (!isDraggingKuas || !kuasAktif) return;
  tandaiPaintSel(staffId, workDate, pillEl);
}

function tandaiPaintSel(staffId, workDate, pillEl) {
  const key = `${staffId}\vert{}${workDate}`;
  pendingPaintMap[key] = { staff_id: staffId, work_date: workDate, shift_code: kuasAktif };
  if (pillEl) {
    pillEl.textContent = kuasAktif;
    pillEl.className = `pill ${getShiftPillClass(kuasAktif)} paint-pending`; } }  document.addEventListener("mouseup", async () => { if (!isDraggingKuas) return; isDraggingKuas = false; const items = Object.values(pendingPaintMap); pendingPaintMap = {}; if (!items.length \vert{}\vert{} isSavingGrid) return;  isSavingGrid = true; setBox("gridMsg", `Menyimpan ${items.length} perubahan kuas...`);
  try {
    const r = await api("schedules?on_conflict=staff_id,work_date", {
      method: "POST",
      headers: { ...hPost, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(items)
    });
    if (!r.ok) {
      setBox("gridMsg", "Gagal menyimpan perubahan kuas ke database.", "err");
    } else {
      for (const it of items) {
        const sid = normStaffId(it.staff_id);
        const oldCode = (gridAdminCache.map?.[sid] || {})[it.work_date] || "-";
        await sesuaikanSaldoStaf(it.staff_id, oldCode, it.shift_code);
        (gridAdminCache.map[sid] ||= {})[it.work_date] = it.shift_code;
      }
      setBox("gridMsg", `${items.length} sel berhasil diubah ke "${items[0].shift_code}".`, "ok");
      catatAuditJadwal(`Kuas ${items.length} sel ->${items[0].shift_code}`);
      await onFilterGridAdminChange();
    }
  } finally {
    isSavingGrid = false;
  }
});

async function isiDefaultBulan() {
  const bCode = $("gridCabang")?.value || "MMBC-BGR";
  const ym = $("blnAdminSelect")?.value || BULAN_MULAI_DROPDOWN;
  if (!confirm(`Isi jadwal default sebulan penuh (${namaBulanYm(ym)}) untuk cabang ${bCode}?`)) return;  const { y, m, days, staff, map } = gridAdminCache; if (!staff?.length) return setBox("gridMsg", "Tidak ada staf aktif untuk diisi.", "err");  backupJadwalBulan = { branch: bCode, ym, rows: [] }; const payload = [];  staff.forEach((s, idx) => { const sid = normStaffId(s.id); for (let d = 1; d <= days; d++) { const tgl = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const existing = (map[sid] || {})[tgl];
      if (existing && existing !== "-") {
        backupJadwalBulan.rows.push({ staff_id: s.id, work_date: tgl, shift_code: existing });
      }
      let defShift = "S1";
      if (bCode === "SKJ") defShift = "On";
      else if (bCode === "MMBC-PDG") defShift = tentukanShiftDefaultPdg(s, idx);
      payload.push({ staff_id: s.id, work_date: tgl, shift_code: defShift });
    }
  });

  setBox("gridMsg", "Menyimpan jadwal default...");
  const r = await api("schedules?on_conflict=staff_id,work_date", {
    method: "POST",
    headers: { ...hPost, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(payload)
  });

  if (!r.ok) return setBox("gridMsg", "Gagal mengisi jadwal default.", "err");
  if ($("btnUndoDefaultBulan")) $("btnUndoDefaultBulan").style.display = "inline-flex";
  setBox("gridMsg", `Jadwal default ${namaBulanYm(ym)} (${bCode}) berhasil disimpan.`, "ok");
  catatAuditJadwal(`Isi default ${namaBulanYm(ym)} (${bCode})`); await onFilterGridAdminChange(); }  async function kembalikanJadwalSebelumnya() { if (!backupJadwalBulan?.rows?.length) { return setBox("gridMsg", "Tidak ada data backup sebelumnya untuk dikembalikan.", "err"); } const r = await api("schedules?on_conflict=staff_id,work_date", { method: "POST", headers: { ...hPost, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(backupJadwalBulan.rows) }); if (!r.ok) return setBox("gridMsg", "Gagal mengembalikan jadwal sebelumnya.", "err"); if ($("btnUndoDefaultBulan")) $("btnUndoDefaultBulan").style.display = "none"; setBox("gridMsg", "Jadwal berhasil dikembalikan ke kondisi sebelumnya.", "ok"); backupJadwalBulan = null; await onFilterGridAdminChange(); }  /* ========================================================= 3. REKAP & JAM KERJA + EXPORT EXCEL ========================================================= */ async function muatRekapAdmin() { const bCode = $("fCabang")?.value \vert{}\vert{} "MMBC-BGR"; const ym = $("fBulanSelect")?.value \vert{}\vert{} BULAN_MULAI_DROPDOWN; const isSkj = isSkjCode(bCode); if ($("wrapTarifJam")) $("wrapTarifJam").style.display = isSkj ? "inline-flex" : "none"; const tarif = Number($("tarifPerJam")?.value \vert{}\vert{} 0);  if (!mapCabang[bCode]?.id) await muatCabang(); const [y, m] = ym.split("-").map(Number); const days = new Date(y, m, 0).getDate(); const d1 = `${y}-${String(m).padStart(2, "0")}-01`; const d2 = `${y}-${String(m).padStart(2, "0")}-${String(days).padStart(2, "0")}`;
  const bId = mapCabang[bCode]?.id || "";

  if ($("tbRekapPerStaf")) $("tbRekapPerStaf").innerHTML = `<tr><td colspan="6"><span class="pill p-s">Memuat rekap...</span></td></tr>`;
  if ($("tbSemuaAbsenBulan")) $("tbSemuaAbsenBulan").innerHTML = `<tr><td colspan="12"><span class="pill p-s">Memuat detail absensi...</span></td></tr>`;

  try {
    const [stRes, rkRes] = await Promise.all([
      api(`staff?select=id,staff_code,full_name,branch_id&is_active=eq.true${bId ? `&branch_id=eq.${bId}` : ""}&order=staff_code.asc`), api(`v_rekap_absensi?tanggal=gte.${d1}&tanggal=lte.${d2}&order=tanggal.desc&limit=2000`, { cache: "no-store" }) ]); const stList = urutkanStafCabang(stRes.ok ? await stRes.json() : [], bCode); const rkAll = rkRes.ok ? await rkRes.json() : [];  const validCodes = new Set(stList.map(s => normCode(s.staff_code)).filter(Boolean)); const absenRows = (Array.isArray(rkAll) ? rkAll : []).filter(x => { const kd = normCode(x.id_staf \vert{}\vert{} x.staff_code); const tg = toYmd(x.tanggal \vert{}\vert{} x.attendance_date); if (isRowDihapusLokal(kd, tg)) return false; return validCodes.size ? validCodes.has(kd) : cocokCabang(x, bCode); }).map(x => { const kd = normCode(x.id_staf \vert{}\vert{} x.staff_code); const tg = toYmd(x.tanggal \vert{}\vert{} x.attendance_date); const kor = getKoreksiRow(kd, tg); const jm = fmtJamMenit(x.jam_masuk); const jp = fmtJamMenit(x.jam_pulang); const rehat = Number(kor?.rehat_menit ?? x.rehat_menit ?? 0); const durasiMenit = hitungMenitKerja(jm === "-" ? "" : jm, jp === "-" ? "" : jp, rehat); const rawStatus = x.status_shift \vert{}\vert{} x.status \vert{}\vert{} "-"; const statusMode = kor?.status_mode \vert{}\vert{} "asli"; const statusTampil = statusMode === "tidak_terlambat" ? "Tidak Terlambat" : (statusMode === "hadir" ? "Hadir" : rawStatus); return { kode: kd, nama: x.nama_staf \vert{}\vert{} x.full_name \vert{}\vert{} "-", tanggal: tg, masuk: jm, pulang: jp, durasiMenit, status: statusTampil, statusMode, keterangan: kor?.keterangan \vert{}\vert{} x.keterangan \vert{}\vert{} "-", diubahOleh: kor?.diubah_oleh \vert{}\vert{} "-", foto: ambilFotoRow(x) }; });  const summaryMap = {}; stList.forEach(s => { const kd = normCode(s.staff_code); summaryMap[kd] = { kode: kd, nama: s.full_name \vert{}\vert{} kd, hadir: 0, telat: 0, totalMenit: 0 }; });  absenRows.forEach(r => { summaryMap[r.kode] \vert{}\vert{}= { kode: r.kode, nama: r.nama, hadir: 0, telat: 0, totalMenit: 0 }; if (isHadirSahRow(r.masuk === "-" ? "" : r.masuk, r.status, r.statusMode)) summaryMap[r.kode].hadir += 1; if (/terlambat\vert{}telat/i.test(String(r.status \vert{}\vert{} ""))) summaryMap[r.kode].telat += 1; summaryMap[r.kode].totalMenit += r.durasiMenit; });  rekapBulanCache = { cabang: bCode, ym, labelBln: namaBulanYm(ym), isSkj, tarif, staffSummary: Object.values(summaryMap), absenRows };  renderRekapBulanan(); } catch { setBox("rekapAdminMsg", "Gagal memuat rekap bulanan.", "err"); } }  function renderRekapBulanan() { const q = ($("cariRekapInput")?.value \vert{}\vert{} "").trim().toLowerCase(); const { staffSummary, absenRows, isSkj, tarif, labelBln } = rekapBulanCache;  const filtSum = q ? staffSummary.filter(s => s.nama.toLowerCase().includes(q)) : staffSummary; const filtAbs = q ? absenRows.filter(a => a.nama.toLowerCase().includes(q)) : absenRows;  if ($("infoRingkasanBulan")) $("infoRingkasanBulan").textContent = `${labelBln} · ${filtSum.length} staf`; if ($("infoJumlahAbsenBulan")) $("infoJumlahAbsenBulan").textContent = `${filtAbs.length} data absen`;

  if ($("thRekapPerStaf")) {
    $("thRekapPerStaf").innerHTML = `<tr><th class="sticky-no">No</th><th class="sticky-n">Nama Staf</th><th>Hadir</th><th>Terlambat</th><th>Total Jam Kerja</th>${isSkj ? `<th>Estimasi Gaji</th>` : ""}</tr>`;
  }
  if ($("tbRekapPerStaf")) {
    $("tbRekapPerStaf").innerHTML = filtSum.length
      ? filtSum.map((s, idx) => {
          const jamFloat = s.totalMenit / 60;
          return `<tr>
            <td class="sticky-no">${idx + 1}</td>
            <td class="sticky-n"><span class="pill p-s sticky-n-text">${escAttr(s.nama)}</span></td>
            <td><span class="pill p-s">${s.hadir} hr</span></td>
            <td><span class="pill p-s">${s.telat}x</span></td>
            <td><span class="pill p-s">${fmtDurasi(s.totalMenit)}</span></td>${isSkj ? `<td><span class="pill p-s">${escAttr(rp(Math.round(jamFloat * tarif)))}</span></td>` : ""}
          </tr>`;
        }).join("")
      : `<tr><td colspan="${isSkj ? 6 : 5}"><span class="pill p-s">Tidak ada data staf.</span></td></tr>`;
  }

  if ($("tbSemuaAbsenBulan")) {
    $("tbSemuaAbsenBulan").innerHTML = filtAbs.length
      ? filtAbs.map((a, idx) => `<tr>
          <td class="sticky-no">${idx + 1}</td>
          <td><span class="pill p-s">${escAttr(a.tanggal)}</span></td>
          <td class="sticky-n"><span class="pill p-s sticky-n-text">${escAttr(a.nama)}</span></td>
          <td>${escAttr(a.masuk)}</td>
          <td>${escAttr(a.pulang)}</td>
          <td><span class="pill p-s">${fmtDurasi(a.durasiMenit)}</span></td>
          <td><span class="pill p-s">${escAttr(a.status)}</span></td>
          <td>${escAttr(a.keterangan)}</td>
          <td>${escAttr(a.diubahOleh)}</td>
          <td>${renderFotoAdminCell(a.foto, a.nama, a.tanggal)}</td>
          <td><button type="button" class="btn btn-xs" onclick="bukaEditAbsen('${escAttr(a.kode)}','${escAttr(a.tanggal)}','${escAttr(a.nama)}')">Edit</button></td>
          <td><button type="button" class="btn btn-xs" onclick="hapusAbsenTesting('${escAttr(a.kode)}','${escAttr(a.tanggal)}','${escAttr(a.nama)}')">Hapus</button></td>
        </tr>`).join("")
      : `<tr><td colspan="12"><span class="pill p-s">Belum ada data absensi pada bulan ini.</span></td></tr>`;

    document.querySelectorAll("#tbSemuaAbsenBulan img[data-foto-raw]").forEach(async img => {
      const raw = img.getAttribute("data-foto-raw");
      const url = await ambilSignedUrlFoto(raw, 3600);
      if (url && isSafeUrl(url)) img.src = url;
    });
  }
}

function bukaEditAbsen(kode, tanggal, nama) {
  editTarget = { kode, tanggal, nama };
  const kor = getKoreksiRow(kode, tanggal);
  if ($("judulEditAbsen")) $("judulEditAbsen").textContent = `Edit Absensi · ${nama}`;
  if ($("infoEditAbsen")) $("infoEditAbsen").textContent = `Kode: ${kode} · Tanggal: ${tanggal}`;
  if ($("editStatusPilihan")) $("editStatusPilihan").value = kor?.status_mode || "tidak_terlambat";
  if ($("editKeterangan")) $("editKeterangan").value = kor?.keterangan || "";
  if ($("wrapEditRehat")) $("wrapEditRehat").style.display = isSkjCode(rekapBulanCache.cabang) ? "block" : "none";
  if ($("editRehatMenit")) $("editRehatMenit").value = kor?.rehat_menit ?? 0;
  $("modalEditAbsen")?.classList.add("open");
}

function tutupEditAbsen() {
  editTarget = null;
  $("modalEditAbsen")?.classList.remove("open");
}

function simpanEditAbsenAdmin() {
  if (!editTarget) return;
  const all = ambilSemuaKoreksi();
  const key = `${normCode(editTarget.kode)}_${normDate(editTarget.tanggal)}`;
  all[key] = {
    status_mode: $("editStatusPilihan")?.value || "tidak_terlambat",
    keterangan: ($("editKeterangan")?.value || "").trim() || "-",
    rehat_menit: Number($("editRehatMenit")?.value || 0),
    diubah_oleh: getPelakuEdit(),
    updated_at: Date.now()
  };
  try { localStorage.setItem(STORAGE_KOREKSI_KEY, JSON.stringify(all)); } catch {}
  tutupEditAbsen();
  muatRekapAdmin();
}

function hapusEditAbsenAdmin() {
  if (!editTarget) return;
  const all = ambilSemuaKoreksi();
  const key = `${normCode(editTarget.kode)}_${normDate(editTarget.tanggal)}`;
  delete all[key];
  try { localStorage.setItem(STORAGE_KOREKSI_KEY, JSON.stringify(all)); } catch {}
  tutupEditAbsen();
  muatRekapAdmin();
}

function hapusAbsenTesting(kode, tanggal, nama) {
  if (!confirm(`Sembunyikan/hapus log absen ${nama} tanggal${tanggal} dari tampilan rekap?`)) return;
  tandaiRowDihapusLokal(kode, tanggal);
  muatRekapAdmin();
}

function exportExcelRekapBulanan() {
  const { cabang: bCode, labelBln, absenRows } = rekapBulanCache;
  if (!absenRows.length) return alert("Tidak ada data untuk di-export.");
  const html = `<table border="1">
    <thead><tr><th>No</th><th>Tanggal</th><th>Kode</th><th>Nama</th><th>Masuk</th><th>Pulang</th><th>Durasi</th><th>Status</th><th>Keterangan</th></tr></thead>
    <tbody>${absenRows.map((a, i) => `<tr> <td>${i + 1}</td><td>${escExcel(a.tanggal)}</td><td>${escExcel(a.kode)}</td><td>${escExcel(a.nama)}</td> <td>${escExcel(a.masuk)}</td><td>${escExcel(a.pulang)}</td><td>${escExcel(fmtDurasi(a.durasiMenit))}</td> <td>${escExcel(a.status)}</td><td>${escExcel(a.keterangan)}</td> </tr>`).join("")}</tbody></table>`; const blob = new Blob([html], { type: "application/vnd.ms-excel" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `Rekap_${bCode}_${labelBln.replace(/\s+/g, "_")}.xls`; a.click(); }  /* ========================================================= 4. RESET PASSWORD (AKSES CABANG) ========================================================= */ async function isiFormKredensialCabang() { const bCode = $("aksesCabangSelect")?.value \vert{}\vert{} "MMBC-BGR"; if ($("aksesPassInput")) $("aksesPassInput").value = ""; try { const r = await api(`app_users?select=username&branch_code=eq.${encodeURIComponent(bCode)}&limit=1`);
    const rows = r.ok ? await r.json() : [];
    if ($("aksesUserInput")) $("aksesUserInput").value = rows?.[0]?.username || "";
  } catch {}
}

async function simpanKredensialCabang() {
  const bCode = $("aksesCabangSelect")?.value || "MMBC-BGR";
  const u = ($("aksesUserInput")?.value || "").trim();
  const p = $("aksesPassInput")?.value || "";
  if (!u) return setBox("aksesMsg", "Username wajib diisi.", "err");

  const res = await rpcAdmin("admin_set_branch_credentials", {
    p_branch_code: bCode,
    p_new_username: u,
    p_new_password: p
  });
  if (res?.ok === false) return setBox("aksesMsg", res.pesan || "Gagal menyimpan kredensial.", "err");
  setBox("aksesMsg", `Kredensial cabang ${bCode} berhasil diperbarui.`, "ok");
  if ($("aksesPassInput")) $("aksesPassInput").value = "";
}

/* =========================================================
5. QR CODE & BARCODE
   ========================================================= */
async function buatQrCabang() {
  const bCode = $("qrCabang")?.value || "MMBC-BGR";
  if ($("qrAdminLogoBadge")) $("qrAdminLogoBadge").innerHTML = renderBranchLogoBadge(bCode);
  if (!mapCabang[bCode]?.id) await muatCabang();
  const bId = mapCabang[bCode]?.id || "";
  const grid = $("qrGrid");
  if (grid) grid.innerHTML = `<span class="pill p-s">Memuat QR staf...</span>`;

  try {
    const r = await api(`staff?select=staff_code,full_name&is_active=eq.true${bId ? `&branch_id=eq.${bId}` : ""}&order=staff_code.asc`);
    const st = urutkanStafCabang(r.ok ? await r.json() : [], bCode);
    if ($("qrInfo")) $("qrInfo").textContent = `Menampilkan ${st.length} QR Code aktif untuk cabang${bCode}.`;
    if (!grid) return;

    grid.innerHTML = st.map((s, idx) => `
      <div class="qr-item">
        <div style="font-size:12px;font-weight:800;color
