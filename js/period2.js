// تحليل نتائج الفترة الثانية + تحليل النتائج النهائية (أيقونتان مميزتان). بقية الأعمال (الخطط العلاجية والإثرائية) تبقى في مجلدها الحالي.
// يُجهَّز تلقائياً عند دخول المديرة أو رئيسة اللجنة: إنشاء المجلدين ومتطلباتهما لجميع المعلمات (مرة واحدة، دون تكرار).
import { App, sb } from './api.js';
import { esc, icon, fmtPct, progressBar, pctClass } from './ui.js';
import { folderLink } from './pages/_common.js';

export const P2_KEY = 'period2';
export const FINAL_KEY = 'final_results';
export const STD_KEY = 'standard_results';

const SHEET = ['كشف الدرجات', 'متوسط الدرجات', 'نسبة النجاح', 'توزيع المستويات', 'خطة التحسين'];

export const P2_CATEGORIES = [
  { key: P2_KEY, title: 'تحليل نتائج الفترة الثانية', icon: 'chart-line', sort: 5, per_teacher: true, student_data: true,
    description: 'كشف درجات الفترة الثانية وتحليل نتائجها لكل مادة وصف',
    reqs: [{ title: 'تحليل نتائج اختبار الفترة الثانية', sort: 1, checklist: [...SHEET, 'مقارنة بالفترة الأولى'] }] },
  { key: FINAL_KEY, title: 'تحليل النتائج النهائية', icon: 'trophy', sort: 6, per_teacher: true, student_data: true,
    description: 'تحليل النتائج النهائية من 100 (الفترتان + الاختبار النهائي) لكل مادة وصف',
    reqs: [{ title: 'تحليل النتائج النهائية', sort: 1, checklist: ['كشف الدرجات من 100', 'متوسط الدرجات', 'نسبة النجاح', 'توزيع المستويات', 'مقارنة بالفترتين الأولى والثانية', 'التوصيات'] }] },
  // للمعلمات المشمولات بنافس فقط (رياضيات ولغتي وعلوم): متطلبها يُنشأ لكل معلمة من معلمات نافس تلقائياً
  { key: STD_KEY, title: 'تحليل النتائج المعيارية', icon: 'gauge', sort: 7, per_teacher: true, student_data: true, perTeacher: true,
    description: 'لمعلمات نافس (الرياضيات ولغتي والعلوم): رفع تحليل النتائج المعيارية للمهارات والمجالات',
    reqs: [{ title: 'تحليل النتائج المعيارية', sort: 1, checklist: ['النتائج حسب المهارة أو المجال', 'نسبة الإتقان لكل مهارة', 'المهارات الأعلى أداءً', 'المهارات الأضعف أداءً', 'المقارنة بالمتوسط', 'التوصيات'] }] },
];
// متطلبات أنشأتها نسخة سابقة وأصبحت مكانها مجلد الخطط العلاجية والإثرائية
const OLD_TITLES = ['الخطة العلاجية – الفترة الثانية', 'الخطة الإثرائية – الفترة الثانية'];

export async function ensurePeriod2() {
  if (!App.isAdmin) return;
  try {
    for (const { reqs, perTeacher, ...cat } of P2_CATEGORIES) {
      const cur = App.categories.find((c) => c.key === cat.key);
      if (!cur) {
        const { error } = await sb.from('categories').insert(cat);
        if (error && !/duplicate|exists/i.test(error.message)) throw error;
        App.categories = [...App.categories, cat].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
      } else if (cur.title !== cat.title || cur.icon !== cat.icon || cur.description !== cat.description) {
        await sb.from('categories').update({ title: cat.title, icon: cat.icon, description: cat.description }).eq('key', cat.key);
        Object.assign(cur, { title: cat.title, icon: cat.icon, description: cat.description });
      }
      if (perTeacher) { await syncStd(cat, reqs); continue; }
      const { data, error: e1 } = await sb.from('requirements').select('title').eq('category_key', cat.key);
      if (e1) throw e1;
      const have = new Set((data || []).map((r) => r.title));
      const rows = reqs.filter((r) => !have.has(r.title)).map((r) => ({
        category_key: cat.key, title: r.title, description: null, checklist: r.checklist, teacher_id: null, due_date: null, sort: r.sort, active: true, created_by: App.user.id,
      }));
      if (rows.length) { const { error } = await sb.from('requirements').insert(rows); if (error) throw error; }
    }
    await sb.from('requirements').update({ active: false }).eq('category_key', P2_KEY).in('title', OLD_TITLES);
  } catch (e) { console.warn('period2 setup', e); }
}

// المعيارية: لكل معلمة لها متطلبات نافس فعّالة (تتبع تحديد معلمات نافس تلقائياً)
async function syncStd(cat, reqs) {
  const [nf, mine] = await Promise.all([
    sb.from('requirements').select('teacher_id').eq('category_key', 'nafes').eq('active', true),
    sb.from('requirements').select('id, teacher_id, title, active').eq('category_key', cat.key),
  ]);
  const want = new Set((nf.data || []).map((r) => r.teacher_id).filter(Boolean));
  const all = mine.data || [];
  const off = all.filter((r) => r.active && !want.has(r.teacher_id)).map((r) => r.id);
  const on = all.filter((r) => !r.active && want.has(r.teacher_id)).map((r) => r.id);
  if (off.length) await sb.from('requirements').update({ active: false }).in('id', off);
  if (on.length) await sb.from('requirements').update({ active: true }).in('id', on);
  const have = new Set(all.map((r) => `${r.teacher_id}|${r.title}`));
  const rows = [...want].flatMap((t) => reqs.filter((r) => !have.has(`${t}|${r.title}`)).map((r) => ({
    category_key: cat.key, title: r.title, description: null, checklist: r.checklist, teacher_id: t, due_date: null, sort: r.sort, active: true, created_by: App.user.id,
  })));
  if (rows.length) { const { error } = await sb.from('requirements').insert(rows); if (error) throw error; }
}

// بطاقات مميزة في أعلى الرئيسية (للمعلمة وللجنة) — تظهر تلقائياً متى وُجد المجلدان، دون المساس بباقي الصفحة
export function featuredResults(byCat = [], myReqs = null) {
  const cats = P2_CATEGORIES.filter((d) => d.key !== STD_KEY || App.isStaff || App.nafes).map((d) => App.categories.find((c) => c.key === d.key)).filter(Boolean);
  if (!cats.length) return '';
  return `<div class="featured-results">${cats.map((c) => {
    const s = byCat.find((x) => x.key === c.key) || {};
    let req = s.required || 0, sub = s.submitted || 0, ok = s.complete || 0;
    if (!App.isStaff && myReqs) { const m = myReqs.filter((r) => r.category_key === c.key); req = m.length; sub = m.filter((r) => r.state !== 'missing').length; ok = m.filter((r) => r.state === 'complete').length; }
    const href = App.isStaff ? folderLink(c.key, null) : folderLink(c.key, App.user.id);
    let badge = '', note = '', bar = '';
    if (App.isStaff) {
      if (req) {
        badge = `<span class="fb ${sub >= req ? 'ok' : 'need'}">${sub >= req ? 'أنجزت الجميع' : `يحتاج إنجاز: ${req - sub}`}</span>`;
        note = `<small>أنجزت ${sub} من ${req} معلمة · معتمد ${ok}</small>`;
        bar = progressBar(Math.round((100 * sub) / req), pctClass(Math.round((100 * sub) / req)));
      }
    } else if (req) {
      if (ok >= req) badge = '<span class="fb ok">منجز ومعتمد</span>';
      else if (sub >= req) badge = '<span class="fb wait">مرفوع – بانتظار الاعتماد</span>';
      else badge = '<span class="fb need">يحتاج إنجاز</span>';
    }
    return `<a class="featured-card" href="${href}">
      <span class="fi">${icon(c.icon || 'chart-line')}</span>
      <span class="fm"><b>${esc(c.title)}</b><small>${esc(c.description || '')}</small>${note}${bar}</span>
      ${badge}
    </a>`;
  }).join('')}</div>`;
}
