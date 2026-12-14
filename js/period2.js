// أعمال الفترة الثانية: الخطة العلاجية + الخطة الإثرائية + تحليل نتائج الاختبار (مثل الفترة الأولى)
// يُجهَّز تلقائياً عند دخول المديرة أو رئيسة اللجنة: إنشاء المجلد ومتطلباته لجميع المعلمات (مرة واحدة، دون تكرار).
import { App, sb } from './api.js';

export const P2_KEY = 'period2';

export const P2_CATEGORY = {
  key: P2_KEY, title: 'أعمال الفترة الثانية', icon: 'calendar-check', sort: 6, per_teacher: true, student_data: true,
  description: 'الخطة العلاجية والخطة الإثرائية وتحليل نتائج اختبار الفترة الثانية لكل مادة',
};

export const P2_REQS = [
  { title: 'الخطة العلاجية – الفترة الثانية', sort: 1,
    checklist: ['الفئة المستهدفة', 'مظاهر الضعف', 'أسباب الضعف', 'الأنشطة العلاجية', 'فترات المتابعة', 'مؤشرات قياس الأثر'] },
  { title: 'الخطة الإثرائية – الفترة الثانية', sort: 2,
    checklist: ['الفئة المستهدفة', 'مظاهر التفوق', 'الأنشطة الإثرائية', 'فترات المتابعة'] },
  { title: 'تحليل نتائج اختبار الفترة الثانية', sort: 3,
    checklist: ['كشف الدرجات', 'متوسط الدرجات', 'نسبة النجاح', 'توزيع المستويات', 'خطة التحسين'] },
];

export async function ensurePeriod2() {
  if (!App.isAdmin) return;
  try {
    if (!App.categories.some((c) => c.key === P2_KEY)) {
      const { error } = await sb.from('categories').insert(P2_CATEGORY);
      if (error && !/duplicate|exists/i.test(error.message)) throw error;
      App.categories = [...App.categories, P2_CATEGORY].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    }
    const { data, error: e1 } = await sb.from('requirements').select('title').eq('category_key', P2_KEY);
    if (e1) throw e1;
    const have = new Set((data || []).map((r) => r.title));
    const rows = P2_REQS.filter((r) => !have.has(r.title)).map((r) => ({
      category_key: P2_KEY, title: r.title, description: null, checklist: r.checklist, teacher_id: null, due_date: null, sort: r.sort, active: true, created_by: App.user.id,
    }));
    if (rows.length) { const { error } = await sb.from('requirements').insert(rows); if (error) throw error; }
  } catch (e) { console.warn('period2 setup', e); }
}
