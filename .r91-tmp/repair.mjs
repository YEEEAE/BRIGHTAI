const raw = String.raw`{
  "explanation": "هذا التصنيف يوضح مستوى الخطر الحالي (MEDIUM) بناءً على احتمالية حدوث التهديد وتأثيره المتوقع، حيث أن الاحتمالية متوسطة والتأثير مرتفع نسبيًا. يُعد هذا المستوى تحذيريًا ويحتاج إلى معالجة فورية.",
  "controls": "تنفيذ تدابير أمنية إضافية مثل التشفير، ومصادقة متعددة العوامل، وتحديث الأنظمة الأمنية، وتقييد الوصول إلى الموارد الحساسة.",
  "treatment": \"إجراء تقييم شامل للتهديدات، وتنفيذ خطة إدارة المخاطر المحددة، ومراجعة السياسات الأمنية الحالية لضمان تغطية جميع الثغرات المحتملة.\"\"
}`;
const fixed = raw.replace(/\\"/g, '"');
try { console.log('raw', JSON.parse(raw)); } catch(e) { console.log('raw fail', e.message.slice(0,70)); }
try { console.log('fixed', Object.keys(JSON.parse(fixed))); } catch(e) { console.log('fixed fail', e.message.slice(0,70)); }
