"use client";
import Link from '@/components/full-page-link';
import type {ReactNode} from 'react';
import {ArrowLeft,BookOpenCheck,HeartHandshake,LockKeyhole,Scale,ShieldCheck,Accessibility} from 'lucide-react';
import {PRIVACY_NOTICE_AR,PRIVACY_SECTIONS_AR,PRIVACY_UPDATED_AR} from '@/lib/privacy-text';

const updated='٢٧ أكتوبر ٢٠٢٦';
function TrustHero({kicker,title,copy,icon,updatedAt=updated}:{kicker:string;title:string;copy:string;icon:ReactNode;updatedAt?:string}){return <div className="page-hero trust-hero"><span className="eyebrow">{kicker}</span><div className="trust-icon">{icon}</div><h1>{title}</h1><p>{copy}</p><small>آخر تحديث: {updatedAt}</small></div>}
function Notice({children}:{children:ReactNode}){return <div className="trust-notice"><ShieldCheck size={20}/><p>{children}</p></div>}

export function SupportPage(){return <main className="page-main prose-page trust-page"><TrustHero kicker="المساعدة والدعم" title="خلّينا نبدأ من المشكلة." copy="مسارات واضحة للمشكلة التقنية، التصحيح العلمي، وإدارة الحساب. لا نستخدم المحادثة العامة للأطفال." icon={<HeartHandshake size={31}/>}/><div className="support-grid">
 <section><BookOpenCheck size={23}/><h2>معلومة أو مصدر يحتاج تصحيحًا</h2><p>افتح صفحة المادة ثم اختر «أبلغ عن تصحيح». يصل البلاغ إلى سجل المراجعة ولا يغير النص أو حالة الاعتماد تلقائيًا.</p><Link href="/search">افتح البحث <ArrowLeft size={16}/></Link></section>
 <section><LockKeyhole size={23}/><h2>دخول أو بيانات شخصية</h2><p>سجّل الدخول بالبريد وكلمة المرور من صفحة الدخول، وغيّر كلمة المرور أو احذف حسابك من صفحة «حسابي». لا نطلب رموز دخول عبر الرسائل.</p><Link href="/account">افتح حسابي <ArrowLeft size={16}/></Link></section>
 <section><ShieldCheck size={23}/><h2>محتوى أو سلوك غير مناسب</h2><p>لا تعتمد على بطاقة أو سؤال قيد التحقق بوصفه إرشادًا دينيًا. استخدم صفحة التصحيح مع المرجع المتاح لتسجيل ملاحظتك.</p><Link href="/methodology">اقرأ المنهجية <ArrowLeft size={16}/></Link></section>
 </div><Notice>لا توجد قناة دعم تجارية أو خدمة مدفوعة مفعّلة في هذه النسخة. قبل الإطلاق العام يلزم تحديد مسؤول دعم، وساعات استجابة، وقناة اتصال موثقة.</Notice></main>}

export function PrivacyPage(){return <main className="page-main prose-page trust-page"><TrustHero kicker="الثقة والبيانات" title="خصوصيتك جزء من المنصة." copy="ملخص واضح لما تسجله النسخة التجريبية، ولماذا، وما الذي لا تزال سياساته بحاجة اعتماد قانوني قبل الإطلاق العام." icon={<LockKeyhole size={31}/>} updatedAt={PRIVACY_UPDATED_AR}/><Notice>{PRIVACY_NOTICE_AR}</Notice><article className="method-article">
 {PRIVACY_SECTIONS_AR.map(s=><section key={s.title}><h2>{s.title}</h2><p>{s.body}</p></section>)}
 </article></main>}

export function TermsPage(){return <main className="page-main prose-page trust-page"><TrustHero kicker="استخدام المنصة" title="تعلم باحترام وتحقق." copy="قواعد استخدام أولية تحافظ على أمان التجربة ووضوح حال المحتوى، قبل اعتماد الشروط القانونية النهائية." icon={<Scale size={31}/>}/><Notice>هذه مسودة تشغيلية وليست شروطًا قانونية نهائية أو اتفاقًا تجاريًا. لا توجد مدفوعات أو اشتراكات أو مكافآت شريكة مفعلة في النسخة الحالية.</Notice><article className="method-article">
 <h2>طبيعة المحتوى</h2><p>مواد الأرشيف وبطاقات الإنفوجرافيك والأسئلة الموسومة «قيد التحقق» ليست فتوى ولا مادة معتمدة للنشر أو للتعليم. اقرأ المصدر وحالة المراجعة، ولا تنسب اعتمادًا لمؤسسة أو عالم أو جهة رسمية ما لم يظهر دليل موثق.</p>
 <h2>الاستخدام المقبول</h2><p>لا تحاول تجاوز صلاحيات المراجعة أو تعطيل الخدمة أو جمع محتواها آليًا بصورة تضر بالمنصة أو بالمصادر. لا تنشر بيانات شخصية أو محتوى مسيء عبر بلاغات التصحيح.</p>
 <h2>النقاط والمكافآت</h2><p>النقاط داخل التجربة التعليمية وليست مالًا أو عملة مشفرة أو حقًا نقديًا. أي عرض شريك أو استبدال مستقبلي يحتاج موافقة شريك واضحة وشروطًا خاصة به قبل إتاحته.</p>
 <h2>التغييرات والتصحيحات</h2><p>يمكن تعديل أو سحب المسودات عند اكتشاف مشكلة مصدر أو حق أو صياغة. سجل المراجعة لا يساوي النشر، وتبقى الموافقة النهائية خطوة مستقلة.</p>
 </article></main>}

export function AccessibilityPage(){return <main className="page-main prose-page trust-page"><TrustHero kicker="إتاحة الوصول" title="المعرفة يجب أن تكون قابلة للوصول." copy="الواجهة عربية أولًا، تدعم اتجاه RTL، وتحتوي على تباين وحالات تركيز وتقليل للحركة. ما زالت مراجعة الإتاحة المتخصصة جزءًا من بوابة الإطلاق." icon={<Accessibility size={31}/>}/><div className="process-grid">
 <div><b>١</b><h3>لوحة المفاتيح</h3><p>تظهر حالات التركيز للعناصر التفاعلية ويمكن الوصول للروابط والنماذج بلوحة المفاتيح.</p></div>
 <div><b>٢</b><h3>الحركة</h3><p>تحترم الواجهة تفضيل تقليل الحركة في النظام عند توفره.</p></div>
 <div><b>٣</b><h3>اللغة والاتجاه</h3><p>تعتمد الصفحة العربية RTL، مع فصل حالة ترجمة المحتوى عن لغة الواجهة.</p></div>
 <div><b>٤</b><h3>اختبار قبل الإطلاق</h3><p>يستلزم الإطلاق العام اختبار قارئ الشاشة، التكبير، الهاتف، والتباين لكل مسار رئيسي.</p></div>
 </div><Notice>إذا واجهتك عائق إتاحة في مادة محددة، افتح سجلها وأرسل بلاغ تصحيح موثقًا. ستضاف قناة إتاحة مخصصة قبل الإطلاق العام.</Notice></main>}
