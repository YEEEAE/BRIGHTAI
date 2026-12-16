const states={
 multi:'عدة رسائل',active:'رد واحد',empty:'محادثة فارغة',check:'قبل الإرسال',busy:'قيد المعالجة',input:'منع المدخل',output:'حجب الرد',review:'مراجعة بشرية',provider:'النموذج غير متاح',limit:'نفدت الحصة',expired:'انتهت التجربة',offline:'انقطاع الاتصال',stop:'توقف الانتظار'
}
for(const [key,title] of Object.entries(states)) scenario.add(new Option(title,key))
scenario.setAttribute('aria-label','حالة المعاينة')
scenario.title='تغيير الحالة يعيد ضبط جلسة المعاينة';const sample='كيف أشارك ملخص اجتماع مع فريق خارجي؟'
const messages={
 active:['رد توضيحي · بلا استدلال','احذف أسماء المشاركين وأي معلومات تعرّف بهم. احتفظ بالقرارات والمهام التي تخص الفريق الخارجي، ثم راجع صلاحية المشاركة.'],
 multi:['رد توضيحي · بلا استدلال','ملخص الاجتماع لفريق التنفيذ\n\nاتفق الفريق على مراجعة نطاق العمل يوم الأحد. يرسل منسّق المشروع النسخة المحدّثة بعد اعتمادها.'],
 check:['مثال على اجتياز الفحص','راجع صياغتك. هذه محاكاة لا تفحص نصك ولا ترسله إلى نموذج.','متابعة المحاكاة','busy'],
 busy:['جارٍ انتظار النتيجة…','يظهر الرد دفعة واحدة بعد فحصه. إيقاف الانتظار لا يضمن إلغاء التنفيذ.','إيقاف الانتظار','stop'],
 input:['مُنع الإرسال','يتضمن المثال بيانات تعريف شخصية. احذفها وأعد الفحص. لم يصل الطلب للنموذج.','تعديل النص','edit'],
 output:['حُجب رد النموذج','رصد فحص المخرجات معلومات مقيّدة. اطلب ملخصًا عامًا دون تفاصيل شخصية.','إعادة الصياغة','edit'],
 review:['بانتظار قرار بشري','تحتاج مشاركة المحتوى خارج المؤسسة إلى موافقة مراجع في هذا المثال. لن يُستدعى النموذج قبل الموافقة.','تحقق من القرار','pending'],
 provider:['النموذج غير متاح','تعذر تشغيل النموذج. يمكنك تعديل المسودة حتى تتاح الخدمة.'],
 limit:['نفدت حصة التجربة','توقف الإرسال. يمكنك قراءة رسائل هذه الجلسة.'],
 expired:['انتهت التجربة','هذه الجلسة للقراءة فقط.'],
 offline:['تعذر تأكيد الاتصال','تحقق من حالة الطلب والشبكة قبل إعادة الفحص.','إعادة المحاولة','check'],
 stop:['توقف الانتظار','حالة التنفيذ غير مؤكدة. تحقق من السجل قبل تكرار الطلب.']
}
let sessions=[],current,timer
const locked=()=>['expired','limit','provider'].includes(current.state)
function start(state){
 clearTimeout(timer)
 const turns=state==='empty'?[]:state==='multi'?[[sample,'active'],['اكتب لي مثالًا مختصرًا دون أسماء.',state]]:[[state==='input'?'لخّص بيانات الموظف [معرّف تجريبي]':sample,state]]
 current={state,turns,draft:''}
 sessions.unshift(current)
 render()
}
function button(title,action){
 const b=document.createElement('button')
 b.textContent=title;b.onclick=action;return b
}
function countDraft(){
 current.draft=draft.value
 count.textContent=draft.value.length+' / 2000 حرف'
 count.dir="ltr"
 send.disabled=draft.disabled||!draft.value.trim()||locked()
}
function render(){
 const s=current.state
 scenario.value=s
 items.replaceChildren()
 for(const c of sessions){
 const b=button(c.turns[0]?.[0].slice(0,34)||'محادثة جديدة',()=>{current=c;panel.close();render()})
 b.setAttribute('aria-pressed',String(c===current))
 b.disabled=s==='busy';items.append(b)
 }
 fresh.disabled=locked()||s==='busy'||sessions.length>=12
 model.textContent=['multi','active','output'].includes(s)?'qwen3.5:4b · مثال محلي':s==='provider'?'غير متاح':'الاتصال غير متحقق'
 context.textContent=['multi','active'].includes(s)?'السياق · آخر تبادل فقط':'دون سياق سابق'
 quota.textContent=s==='limit'?'الحصة · نفدت':s==='expired'?'قراءة فقط':'الحصة والرموز · غير متوفرة'
 draft.value=current.draft
 draft.disabled=['busy','expired','limit','review','check'].includes(s)
 countDraft()
 log.replaceChildren()
 if(!current.turns.length){
 log.innerHTML='<div id="intro"><h2>بم نبدأ؟</h2><p>افحص رسالتك قبل الإرسال. استخدم نصًا تجريبيًا فقط.</p></div>'
 intro.append(button('جرّب سؤالًا عن مشاركة ملخص',()=>{draft.value=sample;countDraft();draft.focus()}))
 }
 for(const turn of current.turns){
 const [q,k]=turn,[title,body,action,next]=messages[k]
 const ask=document.createElement('article'),answer=document.createElement('article')
 ask.className='ask';ask.textContent=q
 answer.className='answer'
 const ok=['active','multi'].includes(k)
 answer.innerHTML='<strong class="'+(ok?'':'warn')+'">'+title+'</strong><p>'+body+'</p>'
 if(action)answer.append(button(action,e=>{
 if(next==='pending'){e.target.textContent='ما زالت المراجعة معلّقة';return}
 if(next==='edit'){draft.value=q;countDraft();draft.focus();return}
 update(turn,next)
 if(next==='busy')timer=setTimeout(()=>update(turn,'offline'),6000)
 }))
 const trace=button(ok?'✓ اجتاز الفحص · عرض الدليل':'تفاصيل القرار',()=>traceFor(k))
 if(ok)trace.className='good'
 answer.append(trace)
 log.append(ask,answer)
 }
 log.scrollTop=current.turns.length>1?log.scrollHeight:0
}
function update(turn,k){turn[1]=current.state=k;render()}
draft.oninput=countDraft
send.onclick=()=>{
 current.turns.push([current.draft,'check'])
 current.draft='';current.state='check';render()
}
draft.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send.click()}}
fresh.onclick=()=>{panel.close();start('empty');draft.focus()}
scenario.onchange=()=>{sessions=[];start(scenario.value)}
function show(title,element){
 heading.textContent=title
 detail.replaceChildren(element)
 panel.showModal()
}
function traceFor(k){
 const success=['active','multi','output'].includes(k)
 const n=success?7:({input:2,check:3,review:4,busy:3,stop:3})[k]||0
 const values=['استُلم','سُمح','سُمح','غير مطلوبة','qwen3.5:4b','سُمح','دليل توضيحي']
 if(k==='input')values[1]='مُنع'
 if(k==='review')values[3]='بانتظار المراجع'
 if(k==='output')values[5]='حُجب'
 const div=document.createElement('div')
 div.innerHTML='<small>مسار توضيحي · لا توجد عملية حقيقية</small>'
 ;['المدخل','جدار الحماية','السياسة','البوابة البشرية','النموذج','فحص المخرجات','سجل الأدلة'].forEach((name,i)=>{
 div.innerHTML+='<div class="row">'+name+'<strong>'+(i<n?values[i]:'غير مثبت')+'</strong></div>'
 })
 if(success)div.innerHTML+='<p>نوع الحدث <bdi>secure_chat.completion</bdi><br>بصمة المثال <bdi>DEMO · 84ad…ef12</bdi></p>'
 div.innerHTML+='<p>تستخدم المتابعة آخر سؤال وردّ فقط عند توفر إيصال صالح واتساع السياق. قد تُرسل الرسالة منفردة.</p>'
 show('مسار الحوكمة',div)
}
inspect.onclick=()=>traceFor(current.state)
function drawer(el,title){
 const marker=document.createComment('drawer')
 el.before(marker)
 panel.onclose=()=>{marker.replaceWith(el);panel.onclose=null}
 show(title,el)
}
past.onclick=()=>drawer(threads,'محادثات الجلسة')
openNavBtn.onclick=()=>drawer(appSidebar,'المختبر')
collapseNavBtn.onclick=()=>{
 const folded=appShell.classList.toggle('is-collapsed')
 collapseNavBtn.setAttribute('aria-expanded',String(!folded))
 collapseNavBtn.setAttribute('aria-label',folded?'توسيع القائمة':'طي القائمة')
}
collapseNavBtn.setAttribute('aria-expanded','false')
collapseNavBtn.setAttribute('aria-label','توسيع القائمة')
start('multi')
