// مستعرض المجلد: مجلدات المعلمات ← المجلدات الفرعية ← الملفات
import { App, sb, q, catOf, subjectName, gradeName, teacherNameMap, signedUrl } from '../api.js';
import { esc, icon, fmtNum, fmtPct, fmtSize, timeAgo, statusChip, reqChip, fileIcon, emptyState, progressBar, pctClass, toast, promptBox, confirmBox, errMsg, withBusy, refreshIcons, STATUS, initials } from '../ui.js';
import { pageHead, catIcon, folderLink } from './_common.js';
import { openUploadDialog, analyzeMany } from '../upload.js';
import { rerender } from '../main.js';
import { NAFES_KEY, NAFES_SECTIONS, nafesSubjectIds, setNafesTeachers } from '../nafes.js';
import { modal } from '../ui.js';

export default async function folder(view, params, query) {
  const cat = catOf(params.cat);
  if (!cat?.title || !App.categories.some((c) => c.key === params.cat)) throw new Error('المجلد غير موجود');

  // مجلد بحسب المعلمات: الإدارة ترى قائمة المعلمات أولاً، والمعلمة تُحوَّل لمجلدها
  if (cat.per_teacher && !params.teacher) {
    if (!App.isStaff) { location.replace(folderLink(cat.key, App.user.id)); return; }
    return teacherList(view, cat, query);
  }
  const teacherId = params.teacher && params.teacher !== 'general' ? params.teacher : null;
  if (!teacherId && !App.isStaff) throw new Error('هذا المجلد مشترك للجنة والإدارة');
  if (teacherId && !App.isStaff && teacherId !== App.user.id) throw new Error('لا يمكنك فتح مجلد معلمة أخرى');
  return browser(view, cat, teacherId, query.path || '');
}

async function teacherList(view, cat, query = {}) {
  const [prog, reqs, files, asg] = await Promise.all([q.progress(), q.reqStatus(), q.files({ category: cat.key }), q.assignments().catch(() => [])]);
  const byT = {};
  files.forEach((f) => { (byT[f.teacher_id] ||= []).push(f); });
  // نافس: معلمات العلوم والرياضيات واللغة العربية فقط (من لديهن متطلبات نافس أو ملفات فيه)
  const nafesOnly = cat.key === NAFES_KEY;
  const rows = prog.filter((t) => t.active && (!nafesOnly || reqs.some((x) => x.teacher_id === t.teacher_id && x.category_key === cat.key) || files.some((f) => f.teacher_id === t.teacher_id))).map((t) => {
    const r = reqs.filter((x) => x.teacher_id === t.teacher_id && x.category_key === cat.key);
    const submitted = r.filter((x) => x.state !== 'missing').length;
    const fs = byT[t.teacher_id] || [];
    return { ...t, req: r.length, submitted, pct: r.length ? Math.round((100 * submitted) / r.length) : null, files: fs.length,
      review: fs.filter((f) => ['read_ok', 'needs_review'].includes(f.status)).length, last: fs[0]?.created_at };
  });
  view.innerHTML = `
    ${pageHead(`${icon(catIcon(cat.key))} ${esc(cat.title)}`, esc(cat.description || ''), `
      ${nafesOnly && App.isAdmin ? `<button class="btn primary" data-nafes>${icon('users')} تحديد معلمات نافس</button>` : ''}
      ${App.isStaff ? `<a class="btn" href="#/review">${icon('clipboard-check')} المراجعة والاعتماد</a>` : ''}
      <button class="btn" data-miss>${icon('list-checks')} من لم يرفع؟</button>
      <button class="btn" data-mk>${icon('folder-plus')} إنشاء مجلدات المعلمات الفرعية</button>`,
      `<a href="#/folders">المجلدات</a> ${icon('chevron-left')} <span>${esc(cat.title)}</span>`)}
    <div class="card">
      <div class="filters" style="margin-bottom:12px">
        <input type="search" placeholder="بحث باسم المعلمة أو المادة أو الملف" data-f>
        <select data-st><option value="">كل الحالات</option><option value="missing">لديها نواقص</option><option value="review">بانتظار مراجعة</option><option value="done">مكتمل الرفع</option></select>
        <div class="row" style="gap:6px;margin-inline-start:auto">
          <button class="btn sm" data-mode="subject">${icon('book-open')} حسب المادة</button>
          <button class="btn sm" data-mode="show">${icon('users')} حسب المعلمة</button>
          <button class="btn sm" data-mode="folders">${icon('folder')} المجلدات</button>
        </div>
      </div>
      <div class="sub-folders" data-grid></div>
    </div>`;
  const grid = view.querySelector('[data-grid]');
  view.querySelector('[data-miss]')?.addEventListener('click', () => {
    const miss = rows.filter((t) => (t.req ? t.submitted < t.req : !t.files)).map((t) => t.full_name);
    const done = rows.length - miss.length;
    const text = miss.length ? `السلام عليكم، تذكير برفع «${cat.title}» في موقع التحصيل الدراسي:\n` + miss.map((n) => '• ' + n).join('\n') : '';
    const m = modal({ title: `من لم يرفع — ${cat.title}`, body: `<p>رفعت <b>${done}</b> من <b>${rows.length}</b> معلمة${miss.length ? ` — لم يرفع <b>${miss.length}</b>:` : ' — الجميع رفعن.'}</p>${miss.length ? `<ol style="line-height:2">${miss.map((n) => `<li>${esc(n)}</li>`).join('')}</ol><textarea readonly rows="${Math.min(10, miss.length + 2)}" style="width:100%" data-t>${esc(text)}</textarea>` : ''}`, footer: `${miss.length ? `<button class="btn primary" data-cp>${icon('copy')} نسخ رسالة التذكير</button>` : ''}<button class="btn ghost" data-close>إغلاق</button>` });
    m.$('[data-cp]')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(text); toast('تم النسخ', 'ok'); } catch (_) { const t = m.$('[data-t]'); t.select(); toast('حدّدتُ النص، انسخيه يدوياً', 'warn'); } });
  });
  // العرض السريع: اسم المعلمة ثم ملفاتها، والضغط على الملف يفتحه مباشرة (مناسب لعرض العمل للزوار)
  let mode = query.view || (() => { try { return localStorage.getItem('tahseel-folder-mode'); } catch (_) { return null; } })() || (App.profile.role === 'principal' ? 'subject' : 'folders');
  const setMode = (m) => { mode = m; try { localStorage.setItem('tahseel-folder-mode', m); } catch (_) {} paint(); };
  view.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  // المادة لكل ملف: من بيانات الملف، أو اسم مجلده الأول إن كان مادة، أو مادة المعلمة إن كانت تدرّس مادة واحدة
  const subjNames = new Set(App.subjects.map((x) => x.name));
  const tName = new Map(rows.map((r) => [r.teacher_id, r.full_name]));
  const subjOf = (f) => {
    if (f.subject_id && subjectName(f.subject_id)) return subjectName(f.subject_id);
    const top = (f.folder_path || '').split('/')[0];
    if (subjNames.has(top)) return top;
    const ts = [...new Set(asg.filter((a) => a.teacher_id === f.teacher_id).map((a) => subjectName(a.subject_id)).filter(Boolean))];
    return ts.length === 1 ? ts[0] : 'مواد أخرى';
  };
  const fileBtn = (f, who) => `<a class="qs-f" data-open="${f.id}" href="${esc(urls.get(f.storage_path) || '#')}" target="_blank" rel="noopener">${icon(fileIcon(f.name))} <span>${esc(f.name)}${who ? `<small class="qs-who">${esc(who)}</small>` : ''}</span></a>`;
  const subjectList = (q0, tids) => {
    const fs = files.filter((f) => tids.has(f.teacher_id) && (!q0 || [f.name, tName.get(f.teacher_id), subjOf(f)].some((x) => (x || '').includes(q0))));
    if (!fs.length) return emptyState('لا توجد ملفات مطابقة', 'files');
    const groups = new Map();
    fs.forEach((f) => { const k = subjOf(f); (groups.get(k) || groups.set(k, []).get(k)).push(f); });
    const keys = [...groups.keys()].sort((a, b) => (a === 'مواد أخرى') - (b === 'مواد أخرى') || a.localeCompare(b, 'ar'));
    return `<div class="qs-list">${keys.map((k) => {
      const g = groups.get(k).sort((a, b) => (tName.get(a.teacher_id) || '').localeCompare(tName.get(b.teacher_id) || '', 'ar'));
      return `<details class="qs-t" ${q0 || keys.length === 1 ? 'open' : ''}><summary><span class="qs-n">${icon('book-open')} ${esc(k)}</span><span class="chip ok">${fmtNum(g.length)} ملف</span></summary>
        <div class="qs-files">${g.map((f) => fileBtn(f, tName.get(f.teacher_id))).join('')}</div></details>`;
    }).join('')}</div>`;
  };
  const showList = (list) => list.length ? `<div class="qs-list">${list.map((r) => {
      const fs = byT[r.teacher_id] || [];
      return `<details class="qs-t" ${list.length === 1 ? 'open' : ''}><summary><span class="qs-n">${icon('user')} ${esc(r.full_name)}</span><span class="chip ${fs.length ? 'ok' : ''}">${fmtNum(fs.length)} ملف</span></summary>
        ${fs.length ? `<div class="qs-files">${fs.map((f) => fileBtn(f)).join('')}</div>` : '<p class="muted" style="margin:8px 0">لا توجد ملفات بعد</p>'}
      </details>`;
    }).join('')}</div>` : emptyState('لا نتائج مطابقة', 'users');
  const fileById = new Map(files.map((f) => [f.id, f]));
  // روابط مباشرة موقّعة لكل الملفات دفعة واحدة (صالحة ساعتين) فيُفتح الملف بضغطة دون انتظار
  const urls = new Map();
  let urlsAt = 0;
  const loadUrls = async () => {
    const paths = files.map((f) => f.storage_path).filter(Boolean);
    for (let i = 0; i < paths.length; i += 200) {
      const { data } = await sb.storage.from('files').createSignedUrls(paths.slice(i, i + 200), 7200);
      (data || []).forEach((d) => { if (d.signedUrl) urls.set(d.path, d.signedUrl); });
    }
    urlsAt = Date.now();
  };
  grid.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-open]'); if (!b) return;
    const f = fileById.get(b.dataset.open); if (!f) return;
    if (b.getAttribute('href') !== '#' && Date.now() - urlsAt < 100 * 60e3) return; // الرابط جاهز — يفتح مباشرة
    e.preventDefault();
    try { location.href = await signedUrl(f.storage_path); } catch (ex) { toast(errMsg(ex), 'bad'); }
  });
  const paint = () => {
    const f = view.querySelector('[data-f]').value.trim();
    const st = view.querySelector('[data-st]').value;
    const list = rows.filter((r) => (mode === 'subject' || !f || r.full_name.includes(f)) &&
      (!st || (st === 'missing' && r.submitted < r.req) || (st === 'review' && r.review) || (st === 'done' && r.req && r.submitted === r.req)));
    view.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('primary', b.dataset.mode === mode));
    grid.className = mode === 'folders' ? 'sub-folders' : '';
    if (mode === 'show' || mode === 'subject') {
      if (!urlsAt) { grid.innerHTML = '<p class="muted">جارٍ تجهيز الملفات…</p>'; loadUrls().catch(() => { urlsAt = 1; }).then(paint); return; }
      grid.innerHTML = mode === 'subject' ? subjectList(f, new Set(list.map((r) => r.teacher_id))) : showList(list); refreshIcons(); return;
    }
    grid.innerHTML = list.length ? list.map((r) => `<a class="sub-folder" href="${folderLink(cat.key, r.teacher_id)}" style="flex-direction:column;align-items:stretch;gap:8px">
      <div class="row" style="gap:10px;flex-wrap:nowrap">${icon('folder')}<div style="min-width:0"><div class="sn">${esc(r.full_name)}</div>
        <div class="sm">${fmtNum(r.files)} ملف${r.review ? ` · ${fmtNum(r.review)} للمراجعة` : ''}${r.last ? ' · ' + timeAgo(r.last) : ''}</div></div></div>
      ${r.pct !== null ? `<div class="mini-bar">${progressBar(r.pct, pctClass(r.pct))}<small class="num">${r.submitted}/${r.req}</small></div>` : '<small class="muted">لا متطلبات محددة</small>'}
    </a>`).join('') : emptyState(rows.length ? 'لا نتائج مطابقة' : 'لا توجد معلمات مسجلات بعد', 'users');
    refreshIcons();
  };
  view.querySelector('[data-f]').addEventListener('input', paint);
  view.querySelector('[data-st]').addEventListener('change', paint);
  view.querySelector('[data-nafes]')?.addEventListener('click', async () => {
    const people = (await q.teachers()).filter((p) => p.active && p.is_teacher);
    const cur = new Set(rows.map((r) => r.teacher_id));
    const m = modal({ title: 'معلمات نافس المستهدفات', body: `<p class="muted" style="font-size:.85rem">حددي معلمات الثالث المتوسط المشمولات بنافس. تُضاف لكل معلمة محددة متطلبات نافس الأربعة، ومن تُزال علامتها تُوقف متطلباتها مع بقاء ملفاتها محفوظة.</p>
      <div style="display:grid;gap:6px;max-height:360px;overflow:auto">${people.map((p) => `<label class="check"><input type="checkbox" value="${p.id}" ${cur.has(p.id) ? 'checked' : ''}> ${esc(p.full_name)}</label>`).join('')}</div>`,
      footer: `<button class="btn primary" data-save>${icon('save')} حفظ</button><button class="btn ghost" data-close>إلغاء</button>` });
    m.$('[data-save]').addEventListener('click', async (e) => {
      await withBusy(e.currentTarget, async () => {
        try { await setNafesTeachers(m.$$('input:checked').map((c) => c.value)); toast('تم تحديث معلمات نافس', 'ok'); m.close(); rerender(); }
        catch (ex) { toast(errMsg(ex), 'bad', 7000); }
      });
    });
  });
  view.querySelector('[data-mk]').addEventListener('click', async (e) => {
    await withBusy(e.currentTarget, async () => {
      const n = await makeSubjectFolders(cat.key, rows.map((r) => r.teacher_id));
      toast(n ? `أُنشئ ${n} مجلداً فرعياً حسب مواد وصفوف كل معلمة` : 'المجلدات موجودة مسبقاً أو لم تُحدد مواد المعلمات بعد', n ? 'ok' : 'warn');
    });
  });
  paint();
}

// إنشاء مجلدات فرعية: المادة / الصف (+ الفترات لمجلد اختبارات الفترة)
async function makeSubjectFolders(catKey, teacherIds) {
  const asg = await q.assignments();
  let n = 0;
  const periods = catKey === 'period_tests' ? ['الفترة الأولى', 'الفترة الثانية'] : [];
  const nafes = catKey === NAFES_KEY, nsids = nafesSubjectIds();
  for (const tid of teacherIds) {
    if (nafes) {
      for (const sid of [...new Set(asg.filter((x) => x.teacher_id === tid && nsids.includes(x.subject_id)).map((x) => x.subject_id))]) {
        const sn = subjectName(sid);
        for (const p of [sn, ...NAFES_SECTIONS.map((x) => `${sn}/${x}`)]) {
          const { error } = await sb.from('folders').insert({ category_key: catKey, teacher_id: tid, path: p, created_by: App.user.id });
          if (!error) n++;
        }
      }
      continue;
    }
    for (const a of asg.filter((x) => x.teacher_id === tid)) {
      const base = `${subjectName(a.subject_id)}/${gradeName(a.grade_id)}`;
      const paths = [subjectName(a.subject_id), base, ...periods.map((p) => `${base}/${p}`)];
      for (const p of paths) {
        const { error } = await sb.from('folders').insert({ category_key: catKey, teacher_id: tid, path: p, created_by: App.user.id });
        if (!error) n++;
      }
    }
  }
  return n;
}

async function browser(view, cat, teacherId, path) {
  const [files, folders, teacher, reqs] = await Promise.all([
    q.files({ category: cat.key, teacher: teacherId }),
    q.folders(cat.key, teacherId),
    teacherId ? q.teacher(teacherId) : null,
    teacherId ? q.reqStatus(teacherId) : Promise.resolve([]),
  ]);
  const catReqs = reqs.filter((r) => r.category_key === cat.key);
  const prefix = path ? path + '/' : '';
  // المجلدات الفرعية المباشرة في المسار الحالي
  const subSet = new Map();
  const addSub = (p) => {
    if (!p.startsWith(prefix) || p === path) return;
    const name = p.slice(prefix.length).split('/')[0];
    if (name) subSet.set(name, (subSet.get(name) || 0));
  };
  folders.forEach((f) => addSub(f.path));
  files.forEach((f) => { if (f.folder_path) addSub(f.folder_path); });
  files.forEach((f) => { const fp = f.folder_path || ''; if (fp.startsWith(prefix) && fp !== path) { const n = fp.slice(prefix.length).split('/')[0]; if (subSet.has(n)) subSet.set(n, subSet.get(n) + 1); } });
  const here = files.filter((f) => (f.folder_path || '') === path);
  const ownerName = teacher?.full_name || 'المجلد المشترك';
  const canUpload = App.isStaff || teacherId === App.user.id;

  const crumbsParts = path ? path.split('/') : [];
  const crumbs = [
    `<a href="#/folders">المجلدات</a>`,
    cat.per_teacher && App.isStaff ? `<a href="${folderLink(cat.key, null)}">${esc(cat.title)}</a>` : `<a href="${folderLink(cat.key, teacherId)}">${esc(cat.title)}</a>`,
    cat.per_teacher && App.isStaff ? `<a href="${folderLink(cat.key, teacherId)}">${esc(ownerName)}</a>` : '',
    ...crumbsParts.map((p, i) => `<a href="${folderLink(cat.key, teacherId || (cat.per_teacher ? null : null), crumbsParts.slice(0, i + 1).join('/'))}">${esc(p)}</a>`),
  ].filter(Boolean).join(` ${icon('chevron-left')} `);

  view.innerHTML = `
    ${pageHead(`${icon(path ? 'folder-open' : catIcon(cat.key))} ${esc(path ? crumbsParts[crumbsParts.length - 1] : (cat.per_teacher ? ownerName : cat.title))}`,
      cat.per_teacher ? `${esc(cat.title)}${teacher ? ` · ${esc(teacher.full_name)}` : ''}` : esc(cat.description || ''),
      canUpload ? `<button class="btn primary" data-up>${icon('upload')} رفع ملفات أو مجلد</button>
        <button class="btn" data-newf>${icon('folder-plus')} مجلد فرعي</button>
        ${files.some((f) => ['unprocessed', 'failed'].includes(f.status)) ? `<button class="btn" data-anall>${icon('sparkles')} تحليل غير المقروء</button>` : ''}` : '',
      crumbs)}

    ${catReqs.length && !path ? `<div class="card" style="margin-bottom:16px">
      <div class="card-head"><h3>${icon('list-checks')} الملفات المطلوبة في هذا المجلد</h3>
        <span class="muted" style="font-size:.85rem">${catReqs.filter((r) => r.state !== 'missing').length} من ${catReqs.length} مرفوع</span></div>
      <div class="table-wrap"><table><thead><tr><th>المتطلب</th><th>الموعد النهائي</th><th>الحالة</th><th></th></tr></thead><tbody>
      ${catReqs.map((r) => `<tr><td><b>${esc(r.title)}</b></td><td class="num">${esc(r.due_date || '—')}</td><td>${reqChip(r.state)}</td>
        <td class="actions">${canUpload && r.state !== 'complete' ? `<button class="btn sm" data-up-req="${r.requirement_id}">${icon('upload')} رفع</button>` : ''}${App.isAdmin && r.state !== 'complete' && files.some((f) => f.requirement_id === r.requirement_id && f.status !== 'approved') ? `<button class="btn sm primary" data-appr-req="${r.requirement_id}">${icon('badge-check')} اعتماد</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div></div>` : ''}

    ${subSet.size ? `<div class="sub-folders" style="margin-bottom:16px">
      ${[...subSet.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ar')).map(([n, c]) => `<a class="sub-folder" href="${folderLink(cat.key, teacherId, prefix + n)}">${icon('folder')}
        <div><div class="sn">${esc(n)}</div><div class="sm">${fmtNum(c)} ملف</div></div></a>`).join('')}
    </div>` : ''}

    <div class="card">
      <div class="card-head"><h3>${icon('files')} الملفات ${here.length ? `<span class="chip">${fmtNum(here.length)}</span>` : ''}</h3>
        <div class="filters"><input type="search" placeholder="بحث في المجلد" data-ff>
          <select data-fs><option value="">كل الحالات</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></div></div>
      <div data-files></div>
    </div>`;

  const paintFiles = () => {
    const ff = view.querySelector('[data-ff]').value.trim();
    const fs = view.querySelector('[data-fs]').value;
    const list = (ff ? files.filter((f) => f.name.includes(ff) || (f.folder_path || '').includes(ff)) : here).filter((f) => !fs || f.status === fs);
    view.querySelector('[data-files]').innerHTML = list.length ? `<div class="table-wrap"><table>
      <thead><tr><th>الملف</th>${ff ? '<th>المسار</th>' : ''}<th>المادة / الصف</th><th>الحجم</th><th>رُفع</th><th>الحالة</th><th></th></tr></thead><tbody>
      ${list.map((f) => `<tr>
        <td><a class="file-name" href="#/file/${f.id}">${icon(fileIcon(f.name))}<span>${esc(f.name)}</span></a></td>
        ${ff ? `<td class="muted">${esc(f.folder_path || '—')}</td>` : ''}
        <td class="muted">${esc([subjectName(f.subject_id), gradeName(f.grade_id)].filter(Boolean).join(' · ') || '—')}</td>
        <td class="num muted">${fmtSize(f.size_bytes)}</td>
        <td class="muted">${timeAgo(f.created_at)}</td>
        <td>${statusChip(f.status)}</td>
        <td class="actions"><button class="btn sm ghost" data-dl="${f.id}" title="تنزيل">${icon('download')}</button>
          <a class="btn sm" href="#/file/${f.id}">${icon('eye')} فتح</a></td>
      </tr>`).join('')}</tbody></table></div>`
      : emptyState(files.length ? 'لا توجد ملفات في هذا المستوى' : 'المجلد فارغ — ابدئي برفع الملفات', 'folder-open');
    refreshIcons();
    view.querySelectorAll('[data-dl]').forEach((b) => b.addEventListener('click', async () => {
      const f = files.find((x) => x.id === b.dataset.dl);
      try { location.href = await signedUrl(f.storage_path, true, f.name); } catch (e) { toast(errMsg(e), 'bad'); }
    }));
  };
  view.querySelector('[data-ff]').addEventListener('input', paintFiles);
  view.querySelector('[data-fs]').addEventListener('change', paintFiles);
  paintFiles();

  const up = (requirementId) => openUploadDialog({ category: cat.key, teacherId, folderPath: path, requirementId, onDone: () => setTimeout(rerender, 400) });
  view.querySelector('[data-up]')?.addEventListener('click', () => up(null));
  view.querySelectorAll('[data-up-req]').forEach((b) => b.addEventListener('click', () => up(b.dataset.upReq)));
  // اعتماد سريع: يعتمد كل ملفات المتطلب غير المعتمدة لهذه المعلمة (بما فيها ملفات المجلدات الفرعية)
  view.querySelectorAll('[data-appr-req]').forEach((b) => b.addEventListener('click', async () => {
    const list = files.filter((f) => f.requirement_id === b.dataset.apprReq && f.status !== 'approved');
    if (!list.length) return;
    if (!(await confirmBox(`اعتماد ${list.length} ملف لهذا المتطلب؟ تأكدي أنك راجعتِها. سيُحسب المتطلب مكتملاً ويصل إشعار للمعلمة.`, { ok: 'اعتماد' }))) return;
    await withBusy(b, async () => {
      let ok = 0, last = null;
      for (const f of list) { const { error } = await sb.rpc('review_file', { p_file: f.id, p_decision: 'approve', p_note: null }); if (error) last = error; else ok++; }
      toast(last ? `اعتُمد ${ok} من ${list.length} — ${errMsg(last)}` : `تم اعتماد ${ok} ملف`, last ? 'warn' : 'ok', last ? 7000 : undefined);
      rerender();
    });
  }));
  view.querySelector('[data-newf]')?.addEventListener('click', async () => {
    const name = await promptBox('اسم المجلد الفرعي', { title: 'مجلد فرعي جديد', required: true, ok: 'إنشاء' });
    if (!name) return;
    const clean = name.replace(/[\/\\]/g, '-').trim();
    const { error } = await sb.from('folders').insert({ category_key: cat.key, teacher_id: teacherId, path: prefix + clean, created_by: App.user.id });
    if (error) toast(errMsg(error), 'bad'); else { toast('تم إنشاء المجلد', 'ok'); rerender(); }
  });
  view.querySelector('[data-anall]')?.addEventListener('click', async (e) => {
    const list = files.filter((f) => ['unprocessed', 'failed'].includes(f.status));
    if (!(await confirmBox(`سيتم إرسال ${list.length} ملف للقراءة والتحليل. قد يستغرق ذلك بعض الوقت.`, { ok: 'ابدئي' }))) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    const r = await analyzeMany(list, (i, n) => { btn.innerHTML = `<span class="spinner sm"></span> ${i}/${n}`; });
    toast(`اكتمل: ${r.ok} ملف${r.bad ? ` — تعذر ${r.bad}` : ''}`, r.bad ? 'warn' : 'ok');
    rerender();
  });
}
