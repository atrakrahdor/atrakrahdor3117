(function(){
'use strict';
var API='https://ynbtegberxjesxvjevoi.supabase.co/functions/v1/atrak-news-engine';
var FALLBACK='assets/images/atrak-social-preview.jpg';
var PAGE_SIZE=12;
var CATEGORIES=['سنجش و ارزشیابی','امتحانات نهایی','سوابق تحصیلی و ترمیم معدل','آزمون‌های ورودی مدارس','نتایج آزمون و اعتراضات','مصوبات و ضوابط شورا','آیین‌نامه و شیوه‌نامه‌ها','مدارس آموزش از راه دور','مدارس مجازی','مدارس بزرگسالان','ثبت‌نام و پذیرش','حقوق و امور دانش‌آموزان','کیفیت و برنامه‌های آموزشی','سایر موضوعات مرتبط'];
var state={items:[],runs:[],counts:{},media:{},settings:{},filter:'draft',selectedId:null,loading:false,search:'',category:'all',sort:'newest',page:1};
var root=null,button=null;
function adminOn(){try{return typeof window.atrakIsAdminNow==='function'&&window.atrakIsAdminNow()===true}catch(e){return false}}
function writeHeaders(){
 if(typeof window.getSupabaseWriteHeaders!=='function')throw new Error('اتصال امن مدیریت در دسترس نیست؛ دوباره وارد مدیریت شوید.');
 var h=window.getSupabaseWriteHeaders()||{};
 if(!h.apikey)throw new Error('کلید اتصال مدیریت پیدا نشد.');
 h['Content-Type']='application/json';return h;
}
async function call(action,data){
 if(!adminOn())throw new Error('برای مدیریت اخبار باید وارد حساب مدیریت باشید.');
 var response=await fetch(API,{method:'POST',headers:writeHeaders(),body:JSON.stringify(Object.assign({action:action},data||{})),cache:'no-store'});
 var raw=await response.text(),payload={};
 try{payload=raw?JSON.parse(raw):{}}catch(e){throw new Error('پاسخ سرور قابل‌خواندن نیست.')}
 if(!response.ok||payload.ok!==true)throw new Error(payload.error||('خطای سرور: '+response.status));
 return payload.data;
}
function el(tag,cls,txt){var node=document.createElement(tag);if(cls)node.className=cls;if(txt!==undefined)node.textContent=txt;return node}
function faNum(value){try{return new Intl.NumberFormat('fa-IR').format(Number(value)||0)}catch(e){return String(value||0)}}
function faDate(value,withTime){
 if(!value)return 'ثبت نشده';
 var d=new Date(value);if(Number.isNaN(d.getTime()))return String(value);
 try{return new Intl.DateTimeFormat('fa-IR',withTime===false?{dateStyle:'medium'}:{dateStyle:'medium',timeStyle:'short'}).format(d)}catch(e){return d.toLocaleString()}
}
function statusLabel(s){return ({draft:'آماده بررسی',needs_ai:'در صف پردازش',published:'منتشرشده',rejected:'ردشده',error:'نیازمند رسیدگی',dismissed:'کنارگذاشته‌شده'})[s]||s||'نامشخص'}
function setConnection(mode){
 var pill=root&&root.querySelector('[data-news-engine-connection]');if(!pill)return;
 var label=mode==='online'?'موتور خبر متصل':mode==='offline'?'عدم دسترسی به موتور خبر':'در حال بررسی اتصال';
 pill.className='anie-system-pill '+(mode==='online'?'is-online':mode==='offline'?'is-offline':'is-checking');
 var dot=el('i','');pill.replaceChildren(dot,document.createTextNode(label));
}
function setMessage(message,type){
 var box=root&&root.querySelector('[data-news-engine-message]');if(!box)return;
 box.textContent=message||'';box.className='anie-message'+(type?' is-'+type:'');box.hidden=!message;
}
function safeImage(item){
 if(!item||typeof item!=="object")return "";
 var raw=String(item.source_image_url||((String(item.cover_image_kind||"").toLowerCase()==="source")?item.cover_image_url:"")||"").trim();
 try{var u=new URL(raw,location.href);return u.protocol==="https:"&&!u.username&&!u.password?u.toString():""}catch(e){return ""}
}
function appendOfficialImage(visual,item){
 var url=safeImage(item);
 if(!url){visual.classList.add("is-no-image");visual.append(el("span","anie-no-image","بدون عکس رسمی"));return}
 var image=el("img","anie-item-image");image.loading="lazy";image.alt="تصویر رسمی خبر";image.referrerPolicy="no-referrer";image.src=url;
 image.onerror=function(){this.remove();visual.classList.add("is-no-image");visual.append(el("span","anie-no-image","تصویر رسمی در دسترس نیست"))};
 visual.append(image);
}
function safeSource(item){return item.source_url||item.source_post_url||'https://aee.medu.gov.ir'}
function mediaKind(item){return safeImage(item)?"source":"none"}
function statusCount(key){return Number(state.counts[key]||0)}
function filterLabel(key){return ({all:'همه خبرها',draft:'آماده بررسی',needs_ai:'در صف پردازش',error:'نیازمند رسیدگی',published:'منتشرشده',rejected:'ردشده',dismissed:'کنارگذاشته‌شده','missing-image':'بدون تصویر'})[key]||key}
function filterValue(key){return key==='missing-image'?Number(state.media.missing_covers||0):key==='all'?statusCount('all'):statusCount(key)}
function renderStats(){
 var box=root.querySelector('[data-news-engine-stats]');box.replaceChildren();
 var data=[['کل خبرها',statusCount('all'),'all','◫'],['آماده بررسی',statusCount('draft'),'draft','✧'],['خطاهای پردازش',statusCount('error'),'error','!'],['منتشرشده',statusCount('published'),'published','↗']];
 data.forEach(function(row){
  var card=el('button','anie-stat'+(state.filter===row[2]?' is-active':''));card.type='button';card.dataset.filter=row[2];
  card.append(el('span','anie-stat-icon',row[3]));
  var body=el('span','anie-stat-copy');body.append(el('strong','anie-stat-value',faNum(row[1])),el('span','anie-stat-label',row[0]));
  card.append(body);box.append(card);
 });
}
function renderFilters(){
 var box=root.querySelector('[data-news-filters]');if(!box)return;box.replaceChildren();
 [['all','همهٔ خبرها','◫'],['draft','آمادهٔ بررسی','✧'],['needs_ai','در صف پردازش','◌'],['error','نیازمند رسیدگی','!'],['published','منتشرشده','↗'],['rejected','ردشده','×'],['dismissed','کنارگذاشته‌شده','⊘'],['missing-image','بدون تصویر','▧']].forEach(function(row){
  var b=el('button','anie-filter'+(state.filter===row[0]?' is-active':''));b.type='button';b.dataset.filter=row[0];
  b.append(el('span','anie-filter-icon',row[2]),el('span','anie-filter-name',row[1]),el('span','anie-filter-count',faNum(filterValue(row[0]))));box.append(b);
 });
}
function filteredItems(){
 var q=String(state.search||'').trim().toLocaleLowerCase('fa');
 var items=state.items.filter(function(item){
  if(state.filter==='missing-image'){if(item.status!=='draft'||(item.cover_image_url||item.source_image_url))return false}
  else if(state.filter!=='all'&&item.status!==state.filter)return false;
  if(state.category!=='all'&&item.ai_category!==state.category)return false;
  if(q){
   var hay=[item.ai_title,item.original_title,item.ai_summary,item.ai_content,item.original_text,item.source_name,(item.ai_tags||[]).join(' ')].join(' ').toLocaleLowerCase('fa');
   if(hay.indexOf(q)<0)return false;
  }
  return true;
 });
 items.sort(function(a,b){
  if(state.sort==='importance')return Number(b.ai_importance||0)-Number(a.ai_importance||0)||Date.parse(b.source_published_at||b.created_at||0)-Date.parse(a.source_published_at||a.created_at||0);
  if(state.sort==='oldest')return Date.parse(a.source_published_at||a.created_at||0)-Date.parse(b.source_published_at||b.created_at||0);
  return Date.parse(b.source_published_at||b.created_at||0)-Date.parse(a.source_published_at||a.created_at||0);
 });
 return items;
}
function renderList(){
 var box=root.querySelector('[data-news-engine-list]');box.replaceChildren();
 var all=filteredItems(),pages=Math.max(1,Math.ceil(all.length/PAGE_SIZE));
 state.page=Math.max(1,Math.min(state.page,pages));
 var start=(state.page-1)*PAGE_SIZE,items=all.slice(start,start+PAGE_SIZE);
 var count=root.querySelector('[data-news-engine-count]');if(count)count.textContent=faNum(all.length)+' مورد';
 var page=root.querySelector('[data-news-page-indicator]');if(page)page.textContent='صفحهٔ '+faNum(state.page)+' از '+faNum(pages);
 var prev=root.querySelector('[data-page="prev"]'),next=root.querySelector('[data-page="next"]');
 if(prev)prev.disabled=state.page<=1;if(next)next.disabled=state.page>=pages;
 if(!items.length){var empty=el('div','anie-empty');empty.append(el('span','anie-empty-symbol','⌕'),el('strong','','نتیجه‌ای پیدا نشد'),el('small','',state.search?'عبارت جست‌وجو یا فیلترها را تغییر دهید.':'در این بخش خبری وجود ندارد.'));box.append(empty);return}
 items.forEach(function(item){
  var card=el('button','anie-item'+(state.selectedId===item.id?' is-selected':''));card.type='button';card.dataset.id=item.id;
  var visual=el('span','anie-item-visual');appendOfficialImage(visual,item);
  var importance=Number(item.ai_importance||2);visual.append(el('span','anie-priority anie-priority-'+importance,importance>=4?'مهم':importance===3?'ویژه':'خبر'));
  var body=el('span','anie-item-body');
  body.append(el('strong','anie-item-title',item.ai_title||item.original_title||'خبر بدون عنوان'));
  body.append(el('span','anie-item-summary',item.ai_summary||item.original_text||'خلاصه‌ای ثبت نشده است.'));
  var meta=el('span','anie-item-meta');meta.append(el('span','',item.ai_category||'بدون دسته‌بندی'),el('span','',faDate(item.source_published_at||item.collected_at||item.created_at,false)));
  body.append(meta);
  var footer=el('span','anie-item-footer');footer.append(el('span','anie-status anie-status-'+item.status,statusLabel(item.status)));
  footer.append(el('span','anie-image-state '+(item.cover_image_url||item.source_image_url?'has-image':'no-image'),mediaKind(item)==='source'?'تصویر رسمی':'بدون عکس رسمی'));
  card.append(visual,body,footer);box.append(card);
 });
}
function renderRuns(){
 var box=root.querySelector('[data-news-engine-runs]');box.replaceChildren();
 if(!state.runs.length){box.append(el('p','anie-muted','هنوز گزارشی از اجرای سامانه ثبت نشده است.'));return}
 state.runs.slice(0,6).forEach(function(run){
  var row=el('article','anie-run');
  var top=el('div','anie-run-top');top.append(el('strong','anie-run-status anie-run-'+run.status,run.status==='success'?'موفق':run.status==='partial'?'نیازمند بررسی':run.status==='error'?'ناموفق':'در حال اجرا'),el('time','',faDate(run.started_at)));row.append(top);
  var metrics=el('div','anie-run-metrics');metrics.append(el('span','',faNum(run.posts_found||0)+' بررسی'),el('span','',faNum(run.drafts_created||0)+' پیش‌نویس'),el('span','',faNum(run.duplicates_skipped||0)+' تکراری'));row.append(metrics);
  if(run.error_message)row.append(el('p','anie-run-error',run.error_message));
  var sourceErrors=run.details&&run.details.source_errors;if(Array.isArray(sourceErrors)&&sourceErrors.length)row.append(el('p','anie-run-error','منبع: '+sourceErrors.join(' | ')));
  box.append(row);
 });
}
function renderSettings(){
 var enabled=root.querySelector('[data-news-engine-enabled]'),interval=root.querySelector('[data-news-engine-interval]'),maximum=root.querySelector('[data-news-engine-max]');
 if(enabled)enabled.checked=state.settings.enabled!==false;
 if(interval)interval.value=String(Number(state.settings.interval_minutes)||180);
 if(maximum)maximum.value=String(Math.max(1,Math.min(8,Number(state.settings.max_items_per_run)||5)));
 var note=root.querySelector('[data-news-engine-schedule]');
 if(note){var mins=Number(state.settings.interval_minutes)||180;var every=mins%60===0?faNum(mins/60)+' ساعت':faNum(mins)+' دقیقه';note.textContent=state.settings.enabled===false?'دریافت خودکار خاموش است':'دریافت خودکار فعال · هر '+every+' یک‌بار';}
 var media=root.querySelector('[data-news-engine-media-note]');
 if(media){var missing=Number(state.media.missing_covers||0);media.textContent=missing?faNum(missing)+' پیش‌نویس هنوز تصویر ندارند.':'تصویر همهٔ پیش‌نویس‌ها تکمیل است.'}
 var source=root.querySelector('[data-news-engine-source-state]');if(source)source.textContent='منابع: مرکز سنجش، شورای عالی و آموزش از راه دور';
}
function qualityChecks(item){
 var u=item.source_url||item.source_post_url||'',host='';try{host=new URL(u,location.href).hostname.toLowerCase()}catch(e){}
 var official=host==='aee.medu.gov.ir'||host==='www.aee.medu.gov.ir'||host==='sce.ir'||host==='www.sce.ir'||host==='medu.gov.ir'||host==='www.medu.gov.ir';
 var checks=[
  {label:'پیوند منبع برای راستی‌آزمایی موجود است',ok:official,weight:16},
  {label:'متن اولیهٔ منبع قابل بررسی است',ok:String(item.original_text||'').trim().length>=160,weight:14},
  {label:'عنوان خبر کامل و مشخص است',ok:String(item.ai_title||'').trim().length>=15,weight:12},
  {label:'خلاصهٔ خبری مستقل آماده شده است',ok:String(item.ai_summary||'').trim().length>=60,weight:14},
  {label:'متن کامل خبر به‌اندازهٔ کافی تهیه شده است',ok:String(item.ai_content||'').trim().length>=250,weight:18},
  {label:'دسته‌بندی معتبر تعیین شده است',ok:CATEGORIES.indexOf(item.ai_category)>=0,weight:10},
  {label:'تصویر رسمی از صفحهٔ منبع دریافت شده است',ok:mediaKind(item)==='source'&&!!safeImage(item),weight:10},
  {label:'زمان انتشار منبع ثبت شده است',ok:!!item.source_published_at,weight:6}
 ];
 var total=checks.reduce(function(s,c){return s+(c.ok?c.weight:0)},0);
 return {score:total,checks:checks};
}
function field(label,name,value,tag,wide){
 var wrap=el('label','anie-field'+(wide?' is-wide':''));wrap.append(el('span','anie-field-label',label));
 var control=tag==='textarea'?el('textarea','anie-input'):el('input','anie-input');
 control.name=name;if(tag!=='textarea')control.type='text';control.value=value||'';wrap.append(control);return wrap;
}
function makeButton(label,action,cls){var b=el('button','anie-btn '+cls,label);b.type='button';b.dataset.action=action;return b}
function renderEditor(item){
 var editor=root.querySelector('[data-news-engine-editor]');editor.replaceChildren();
 if(!item){editor.classList.add('is-empty');var empty=el('div','anie-empty-editor');empty.append(el('span','anie-empty-symbol','✦'),el('strong','','یک خبر را برای بررسی انتخاب کنید'),el('small','', 'پیش‌نویس را از فهرست انتخاب کنید تا منبع، متن اولیه، خروجی هوش مصنوعی و تصویر آن را کنار هم بررسی کنید.'));editor.append(empty);return}
 editor.classList.remove('is-empty');state.selectedId=item.id;
 var head=el('div','anie-editor-head'),titles=el('div','anie-editor-titles');
 titles.append(el('span','anie-eyebrow','CONTENT REVIEW · ATRAK'),el('h3','',item.ai_title||item.original_title||'خبر جدید'));
 var status=el('span','anie-status anie-status-'+item.status,statusLabel(item.status));head.append(titles,status);editor.append(head);
 var meta=el('div','anie-meta-strip');
 meta.append(el('span','', 'منبع: '+(item.source_name||'منبع رسمی آموزشی')));
 meta.append(el('span','', 'انتشار منبع: '+faDate(item.source_published_at)));
 meta.append(el('span','', 'دریافت: '+faDate(item.collected_at||item.created_at)));
 meta.append(el('span','', 'تلاش AI: '+faNum(item.ai_attempts||0)));
 if(item.ai_model)meta.append(el('span','', 'مدل: '+item.ai_model));
 editor.append(meta);
 var source=el('div','anie-source-box');
 var sourceText=el('div','anie-source-copy');sourceText.append(el('strong','','منبع اصلی خبر'),el('span','',item.source_name||'منبع رسمی آموزشی'));
 var sourceLink=el('a','anie-source-link','بازکردن منبع اصلی ↗');sourceLink.href=safeSource(item);sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';sourceText.append(sourceLink);source.append(sourceText);editor.append(source);
 var quality=qualityChecks(item),qbox=el('section','anie-quality');
 var qhead=el('div','anie-quality-head');var qtitle=el('div','');qtitle.append(el('strong','','چک‌لیست آمادگی انتشار'));qhead.append(qtitle);qhead.append(el('strong','anie-quality-score',faNum(quality.score)+'٪'));qbox.append(qhead);
 var meter=el('div','anie-quality-meter'),fill=el('span','');fill.style.width=quality.score+'%';meter.append(fill);qbox.append(meter);
 var checks=el('div','anie-quality-checks');quality.checks.forEach(function(c){var itemNode=el('span','anie-quality-check '+(c.ok?'is-ok':'is-pending'));itemNode.append(el('span','',c.ok?'✓':'○'),el('span','',c.label));checks.append(itemNode)});qbox.append(checks);
 var warn=el('p','anie-quality-note','این شاخص فقط کامل‌بودن اجزای خبر را می‌سنجد؛ صحت ادعاها باید با متن منبع بررسی شود.');qbox.append(warn);editor.append(qbox);
 var preview=el('div','anie-image-preview');
 var officialImage=safeImage(item);
 if(officialImage){var image=el('img','');image.alt='تصویر رسمی خبر';image.loading='lazy';image.referrerPolicy='no-referrer';image.src=officialImage;image.onerror=function(){this.remove();preview.classList.add('is-no-image')};preview.append(image)}else preview.classList.add('is-no-image');
 var imageInfo=el('div','anie-image-info');imageInfo.append(el('strong','',officialImage?'تصویر رسمی صفحهٔ خبر':'تصویر رسمی موجود نیست'),el('small','',officialImage?'این پیوند تصویر از فرادادهٔ صفحهٔ رسمی خبر دریافت شده است.':'برای جلوگیری از نمایش تصویر ساختگی، این خبر بدون عکس منتشر خواهد شد.'));
 preview.append(imageInfo);editor.append(preview);
 var form=el('div','anie-form');form.dataset.editorForm='true';
 form.append(field('عنوان نهایی خبر','ai_title',item.ai_title||item.original_title));
 form.append(field('خلاصهٔ کوتاه برای کارت خبر','ai_summary',item.ai_summary,'textarea'));
 var cat=el('label','anie-field');cat.append(el('span','anie-field-label','دسته‌بندی'));
 var select=el('select','anie-input');select.name='ai_category';
 CATEGORIES.forEach(function(x){var o=el('option','',x);o.value=x;if(x===(item.ai_category||'سایر موضوعات مرتبط'))o.selected=true;select.append(o)});cat.append(select);form.append(cat);
 var importance=el('label','anie-field');importance.append(el('span','anie-field-label','درجهٔ اهمیت'));
 var imp=el('select','anie-input');imp.name='ai_importance';
 ['۱ · عادی','۲ · معمولی','۳ · مهم','۴ · خیلی مهم','۵ · فوری'].forEach(function(v,i){var o=el('option','',v);o.value=String(i+1);if(Number(item.ai_importance||2)===i+1)o.selected=true;imp.append(o)});importance.append(imp);form.append(importance);
 form.append(field('متن کامل و بازنویسی‌شده','ai_content',item.ai_content||item.original_text,'textarea',true));
 form.append(field('برچسب‌ها (با ویرگول جدا کنید)','ai_tags',(item.ai_tags||[]).join('، ')));
 form.append(field('نشانی تصویر (برای تغییر تصویر)','cover_image_url',item.cover_image_url||item.source_image_url||''));
 editor.append(form);
 var original=el('details','anie-original');var summary=el('summary','','مشاهدهٔ متن اولیهٔ منبع');
 original.append(summary,el('p','',item.original_text||'متن اولیه ثبت نشده است.'));editor.append(original);
 if(item.ai_error){var error=el('div','anie-note is-error');error.textContent='خطای آخر پردازش: '+item.ai_error;editor.append(error)}
 if(item.admin_notes){var note=el('div','anie-note');note.textContent='یادداشت سامانه: '+item.admin_notes;editor.append(note)}
 var actions=el('div','anie-editor-actions');
 actions.append(makeButton('ذخیرهٔ تغییرات','save','anie-btn-secondary'));
 actions.append(makeButton('بازپردازش متن با AI','retry','anie-btn-ghost'));
 actions.append(makeButton('بازیابی تصویر رسمی','retry_cover','anie-btn-ghost'));
 actions.append(makeButton('رد خبر','reject','anie-btn-danger'));
 var publishButton=makeButton(item.status==='published'?'قبلاً منتشر شده':'تأیید و انتشار','publish','anie-btn-primary');
 publishButton.disabled=item.status==='published';actions.append(publishButton);editor.append(actions);
 if(item.status==='published'){
  var publishedNote=el('div','anie-note','این خبر قبلاً در بخش عمومی منتشر شده است. ویرایش این نسخهٔ آرشیوی، خبر عمومی را تغییر نمی‌دهد.');
  editor.insertBefore(publishedNote,actions);
  form.querySelectorAll('input,textarea,select').forEach(function(control){control.disabled=true});
  actions.querySelectorAll('button').forEach(function(control){control.disabled=true});
  publishButton.disabled=true;
 }
}
function getEditorPayload(){
 var form=root.querySelector('[data-editor-form]');if(!form)throw new Error('فرم ویرایش در دسترس نیست.');
 var payload={};['ai_title','ai_summary','ai_content','ai_category','cover_image_url'].forEach(function(key){var f=form.querySelector('[name="'+key+'"]');payload[key]=f?f.value.trim():''});
 var tags=form.querySelector('[name="ai_tags"]');payload.ai_tags=tags?tags.value.split(/[،,]/).map(function(x){return x.trim()}).filter(Boolean):[];
 var importance=form.querySelector('[name="ai_importance"]');payload.ai_importance=importance?Number(importance.value):2;return payload;
}
function renderAll(){
 renderStats();renderFilters();renderList();renderRuns();renderSettings();
 var item=state.selectedId&&state.items.find(function(x){return x.id===state.selectedId});
 renderEditor(item||null);
}
async function reload(selectId){
 state.loading=true;setConnection('checking');setMessage('در حال همگام‌سازی صف خبرها با پایگاه داده…','info');
 try{
  var data=await call('list');setConnection('online');state.items=data.items||[];state.runs=data.runs||[];state.counts=data.counts||{};state.media=data.media||{};state.settings=data.settings||{};
  if(selectId)state.selectedId=selectId;
  if(state.selectedId&&!state.items.some(function(x){return x.id===state.selectedId}))state.selectedId=null;
  renderAll();setMessage('داده‌ها به‌روز شد؛ آمار از پایگاه داده محاسبه شده است.','success');
 }catch(e){setConnection('offline');setMessage(e.message||'دریافت اطلاعات ناموفق بود.','error')}
 finally{state.loading=false}
}
function buildPanel(){
 if(root)return root;
 root=el('div','anie-overlay');root.id='atrakNewsEngineOverlay';root.hidden=true;
 root.innerHTML='<div class="anie-dialog" role="dialog" aria-modal="true" aria-labelledby="anieTitle"><header class="anie-topbar"><div class="anie-brand"><span class="anie-brand-mark">A</span><div><span class="anie-eyebrow">ATRAK / INTELLIGENT EDITORIAL</span><h2 id="anieTitle">مرکز مدیریت اخبار هوشمند</h2><p>گردآوری از منابع رسمی · آماده‌سازی با هوش مصنوعی · تأیید انسانی</p></div></div><div class="anie-topbar-right"><span class="anie-system-pill is-checking" data-news-engine-connection><i></i> در حال بررسی اتصال</span><button type="button" class="anie-close" data-action="close" aria-label="بستن">×</button></div></header><div class="anie-workspace"><aside class="anie-sidebar"><div class="anie-sidebar-title"><span>میز تحریریه</span><small>مدیریت محتوا</small></div><nav class="anie-filters" data-news-filters></nav><div class="anie-sidebar-divider"></div><section class="anie-source-card"><span class="anie-source-card-icon">◎</span><div><strong data-news-engine-source-state>منبع رسمی وزارت</strong><small>مرکز اطلاع‌رسانی و روابط عمومی</small><a href="https://aee.medu.gov.ir" target="_blank" rel="noopener noreferrer">مشاهده کانال رسمی ↗</a></div></section><div class="anie-automation-card"><div class="anie-automation-head"><span class="anie-live-dot"></span><strong>گردآوری خودکار</strong></div><p data-news-engine-schedule>در حال بررسی وضعیت زمان‌بندی…</p><small data-news-engine-media-note>وضعیت تصاویر در حال بارگذاری…</small><details class="anie-settings"><summary>تنظیمات زمان‌بندی</summary><div class="anie-settings-body"><label class="anie-settings-toggle"><input type="checkbox" data-news-engine-enabled><span>فعال‌بودن دریافت خودکار</span></label><label>فاصلهٔ گردآوری<select class="anie-input" data-news-engine-interval><option value="60">هر ۱ ساعت</option><option value="180">هر ۳ ساعت</option><option value="360">هر ۶ ساعت</option><option value="720">هر ۱۲ ساعت</option><option value="1440">هر ۲۴ ساعت</option></select></label><label>تعداد خبر در هر اجرا<input class="anie-input" type="number" min="1" max="8" step="1" value="5" data-news-engine-max></label><button type="button" class="anie-btn anie-btn-primary" data-action="save-settings">ذخیره تنظیمات</button></div></details></div><div class="anie-sidebar-foot"><span>نسخهٔ تحریریه</span><strong>2.0</strong><small>هیچ خبری بدون تأیید مدیر منتشر نمی‌شود.</small></div></aside><main class="anie-main"><div class="anie-page-heading"><div><span class="anie-eyebrow">NEWS INTELLIGENCE CENTER</span><h3>اتاق خبر اترک</h3><p>خبرها را بررسی کنید، متن و تصویر را تأیید کنید و سپس منتشر کنید.</p></div><div class="anie-header-actions"><button type="button" class="anie-btn anie-btn-ghost" data-action="refresh">↻ همگام‌سازی</button><button type="button" class="anie-btn anie-btn-primary" data-action="collect">＋ دریافت خبرهای جدید</button></div></div><section class="anie-stats" data-news-engine-stats></section><div class="anie-toolbar"><label class="anie-search"><span>⌕</span><input type="search" data-news-search placeholder="جست‌وجو در عنوان، خلاصه و متن خبر…" autocomplete="off"></label><select class="anie-input anie-toolbar-select" data-news-category><option value="all">همهٔ دسته‌ها</option><option>اخبار وزارت</option><option>امور مدارس</option><option>دانش‌آموزان</option><option>امتحانات و ارزشیابی</option><option>معلمان</option><option>فرهنگی و پرورشی</option><option>مسابقات و رویدادها</option><option>فناوری آموزشی</option><option>سایر</option></select><select class="anie-input anie-toolbar-select anie-sort" data-news-sort><option value="newest">جدیدترین ابتدا</option><option value="oldest">قدیمی‌ترین ابتدا</option><option value="importance">اهمیت بیشتر</option></select><button type="button" class="anie-btn anie-btn-soft" data-action="repair_cover">▧ بررسی تصویر رسمی ناقص</button></div><div class="anie-message" data-news-engine-message hidden></div><div class="anie-content-grid"><section class="anie-list-pane"><div class="anie-section-heading"><div><h4>صف بررسی و انتشار</h4><p>پیش‌نویس‌ها و وضعیت پردازش هوش مصنوعی</p></div><span class="anie-count" data-news-engine-count>۰ خبر</span></div><div class="anie-list" data-news-engine-list></div><div class="anie-pagination"><button type="button" class="anie-page-btn" data-page="prev" disabled>قبلی</button><span data-news-page-indicator>صفحهٔ ۱ از ۱</span><button type="button" class="anie-page-btn" data-page="next" disabled>بعدی</button></div></section><section class="anie-editor-pane is-empty" data-news-engine-editor><div class="anie-empty-editor"><span class="anie-empty-symbol">✦</span><strong>یک خبر را برای بررسی انتخاب کنید</strong><small>منبع، متن اولیه، خلاصهٔ هوشمند و تصویر خبر در کنار هم نمایش داده می‌شوند.</small></div></section></div><section class="anie-history"><div class="anie-section-heading"><div><h4>گزارش گردش کار</h4><p>آخرین اجراهای دستی و زمان‌بندی‌شده</p></div><span class="anie-history-caption">گزارش زندهٔ موتور خبر</span></div><div class="anie-runs" data-news-engine-runs></div></section></main></div><footer class="anie-footer"><span>ATRAK · Intelligent Newsroom</span><span>سنجش آموزش‌وپرورش · شورای عالی · آموزش از راه دور · تأیید انسانی</span></footer></div>';
 document.body.append(root);
 root.addEventListener('click',handleClick);
 root.addEventListener('input',function(e){if(e.target.matches('[data-news-search]')){state.search=e.target.value;state.page=1;renderList()}});
 root.addEventListener('change',function(e){
  if(e.target.matches('[data-news-category]')){state.category=e.target.value;state.page=1;renderList()}
  if(e.target.matches('[data-news-sort]')){state.sort=e.target.value;state.page=1;renderList()}
  if(e.target.matches('[data-filter]')){state.filter=e.target.dataset.filter;state.page=1;renderStats();renderFilters();renderList()}
 });
 document.addEventListener('keydown',function(e){if(e.key==='Escape'&&root&&!root.hidden)closePanel()});
 return root;
}
function openPanel(){
 if(!adminOn()){alert('ابتدا وارد حساب مدیریت سایت شوید.');return}
 buildPanel();root.hidden=false;document.body.classList.add('anie-lock');reload();
}
function closePanel(){if(root)root.hidden=true;document.body.classList.remove('anie-lock')}
function setBusy(btn,busy,label){if(!btn)return;btn.disabled=!!busy;if(label)btn.textContent=label}
async function handleClick(e){
 var filter=e.target.closest('[data-filter]');if(filter){state.filter=filter.dataset.filter;state.page=1;renderStats();renderFilters();renderList();return}
 var page=e.target.closest('[data-page]');if(page){state.page+=page.dataset.page==='next'?1:-1;renderList();return}
 var card=e.target.closest('.anie-item');if(card){var it=state.items.find(function(x){return x.id===card.dataset.id});if(it){state.selectedId=it.id;renderList();renderEditor(it)}return}
 var btn=e.target.closest('[data-action]');if(!btn)return;
 var action=btn.dataset.action;
 if(action==='close'){closePanel();return}
 if(action==='refresh'){btn.disabled=true;try{await reload()}finally{btn.disabled=false}return}
 if(action==='save-settings'){
  var enabledField=root.querySelector('[data-news-engine-enabled]'),intervalField=root.querySelector('[data-news-engine-interval]'),maxField=root.querySelector('[data-news-engine-max]');
  var payload={enabled:!!(enabledField&&enabledField.checked),interval_minutes:Number(intervalField&&intervalField.value)||180,max_items_per_run:Number(maxField&&maxField.value)||5};
  if(payload.max_items_per_run<1||payload.max_items_per_run>8){setMessage('حداکثر تعداد خبر در هر اجرا باید بین ۱ تا ۸ باشد.','error');return}
  setBusy(btn,true,'در حال ذخیره…');
  try{await call('settings',payload);await reload();setMessage('تنظیمات گردآوری ذخیره شد.','success')}
  catch(err){setMessage(err.message||'ذخیره تنظیمات ناموفق بود.','error')}
  finally{setBusy(btn,false,'ذخیره تنظیمات')}
  return;
 }
 if(action==='collect'){
  setBusy(btn,true,'در حال دریافت…');setMessage('در حال بررسی منابع تخصصی سنجش، شورای عالی و آموزش از راه دور…','info');
  try{
   var result=await call('collect');await reload();
   var msg='گردآوری پایان یافت: '+faNum(result.posts_found||0)+' خبر بررسی، '+faNum(result.drafts_created||0)+' پیش‌نویس آماده و '+faNum(result.duplicates_skipped||0)+' مورد تکراری.';
   if(result.error_message)msg+=' جزئیات: '+result.error_message;
   setMessage(msg,result.status==='success'?'success':'warning');
  }catch(err){setMessage(err.message||'گردآوری اخبار ناموفق بود.','error')}
  finally{setBusy(btn,false,'＋ دریافت خبرهای جدید')}
  return;
 }
 if(action==='repair_cover'){
  setBusy(btn,true,'در حال تکمیل تصاویر…');setMessage('در حال بررسی پیوند تصویر رسمی در صفحهٔ خبر برای حداکثر دو پیش‌نویس…','info');
  try{
   var repaired=await call('repair_covers');await reload(state.selectedId);
   if(!repaired.attempted)setMessage(repaired.message||'تصویر همهٔ پیش‌نویس‌ها تکمیل است.','success');
   else{
    var statusText='این مرحله: '+faNum(repaired.succeeded||0)+' تصویر تکمیل شد';
    if(repaired.failed)statusText+=' و '+faNum(repaired.failed)+' مورد ناموفق بود';
    statusText+='؛ تصاویر باقی‌مانده: '+faNum(repaired.remaining||0);
    setMessage(statusText,repaired.failed?'warning':'success');
   }
  }catch(err){setMessage(err.message||'تکمیل تصاویر ناموفق بود.','error')}
  finally{setBusy(btn,false,'▧ بررسی تصویر رسمی ناقص')}
  return;
 }
 var item=state.items.find(function(x){return x.id===state.selectedId});if(!item){setMessage('ابتدا یک خبر را از فهرست انتخاب کنید.','error');return}
 if(action==='save'||action==='publish'){
  if(action==='publish'&&!confirm('خبر پس از ذخیرهٔ تغییرات و تأیید شما در اخبار عمومی اترک منتشر شود؟'))return;
  setBusy(btn,true,action==='publish'?'در حال انتشار…':'در حال ذخیره…');
  try{
   var payload=getEditorPayload();await call('update',Object.assign({id:item.id},payload));
   if(action==='publish')await call('publish',{id:item.id});
   await reload(item.id);
   setMessage(action==='publish'?'خبر با موفقیت در بخش اخبار عمومی اترک منتشر شد.':'تغییرات پیش‌نویس ذخیره شد.','success');
  }catch(err){setMessage(err.message||'ذخیره یا انتشار ناموفق بود.','error')}
  finally{setBusy(btn,false,action==='publish'?'تأیید و انتشار':'ذخیرهٔ تغییرات')}
  return;
 }
 if(action==='retry'){
  setBusy(btn,true,'در حال بازپردازش…');
  try{await call('retry_ai',{id:item.id});await reload(item.id);setMessage('متن خبر دوباره با هوش مصنوعی پردازش شد.','success')}
  catch(err){setMessage(err.message||'بازپردازش ناموفق بود.','error')}
  finally{setBusy(btn,false,'بازپردازش متن با AI')}
  return;
 }
 if(action==='retry_cover'){
  setBusy(btn,true,'در حال بررسی پیوند تصویر رسمی…');
  try{var result=await call('retry_cover',{id:item.id});await reload(item.id);setMessage(result.kind==='source'?'پیوند تصویر رسمی بازیابی شد.':result.kind==='none'?'در صفحهٔ رسمی تصویر موجود نیست؛ خبر بدون عکس می‌ماند.':'بازیابی تصویر رسمی ناموفق بود.',result.kind==='source'?'success':result.kind==='none'?'warning':'error')}
  catch(err){setMessage(err.message||'تولید تصویر ناموفق بود.','error')}
  finally{setBusy(btn,false,'بازیابی تصویر رسمی')}
  return;
 }
 if(action==='reject'){
  if(!confirm('این خبر از صف بررسی و انتشار خارج شود؟'))return;
  setBusy(btn,true,'در حال ثبت…');
  try{await call('reject',{id:item.id});state.selectedId=null;await reload();setMessage('خبر با موفقیت رد شد.','success')}
  catch(err){setMessage(err.message||'رد خبر ناموفق بود.','error')}
  finally{setBusy(btn,false,'رد خبر')}
  return;
 }
}
function syncAdminButton(){
 var bar=document.getElementById('adminBanner');if(!bar)return;
 var slot=bar.querySelector(':scope > div')||bar;
 if(!button){button=el('button','anie-admin-trigger','✦ تحریریهٔ هوشمند');button.type='button';button.addEventListener('click',openPanel)}
 if(!button.isConnected||button.parentElement!==slot)slot.append(button);
 button.hidden=!adminOn();if(root&&!root.hidden&&!adminOn())closePanel();
}
function init(){
 syncAdminButton();
 var bar=document.getElementById('adminBanner');
 if(bar&&typeof MutationObserver!=='undefined')new MutationObserver(syncAdminButton).observe(bar,{attributes:true,attributeFilter:['style','class'],childList:true,subtree:false});
 if(typeof window.toggleAdmin==='function'&&!window.toggleAdmin.__anieWrapped){
  var original=window.toggleAdmin;
  var wrapped=function(){var r=original.apply(this,arguments);setTimeout(syncAdminButton,60);return r};
  wrapped.__anieWrapped=true;window.toggleAdmin=wrapped;
 }
 setTimeout(syncAdminButton,500);setTimeout(syncAdminButton,1500);setTimeout(syncAdminButton,3500);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
window.openAtrakNewsIntelligence=openPanel;

/* Atrak specialist-newsroom patch: source-aware categories and reversible suggestion dismissal. */
CATEGORIES=["سنجش و ارزشیابی","امتحانات نهایی","سوابق تحصیلی و ترمیم معدل","آزمون‌های ورودی مدارس","نتایج آزمون و اعتراضات","مصوبات و ضوابط شورا","آیین‌نامه و شیوه‌نامه‌ها","مدارس آموزش از راه دور","مدارس مجازی","مدارس بزرگسالان","ثبت‌نام و پذیرش","حقوق و امور دانش‌آموزان","کیفیت و برنامه‌های آموزشی","سایر موضوعات مرتبط"];
var LEGACY_CATEGORIES=['اخبار وزارت','امور مدارس','دانش‌آموزان','امتحانات و ارزشیابی','معلمان','فرهنگی و پرورشی','مسابقات و رویدادها','فناوری آموزشی','سایر'];
statusLabel=function(s){return ({draft:'آماده بررسی',needs_ai:'در صف پردازش',published:'منتشرشده',rejected:'ردشده',error:'نیازمند رسیدگی',dismissed:'کنارگذاشته‌شده'})[s]||s||'نامشخص'};
safeSource=function(item){return item.source_url||item.source_post_url||'https://aee.medu.gov.ir'};
filterLabel=function(key){return ({all:'همه خبرها',draft:'آماده بررسی',needs_ai:'در صف پردازش',error:'نیازمند رسیدگی',published:'منتشرشده',rejected:'ردشده',dismissed:'کنارگذاشته‌شده','missing-image':'بدون تصویر'})[key]||key};
renderFilters=function(){
 var box=root.querySelector('[data-news-filters]');if(!box)return;box.replaceChildren();
 [['all','همهٔ خبرها','◫'],['draft','آمادهٔ بررسی','✧'],['needs_ai','در صف پردازش','◌'],['error','نیازمند رسیدگی','!'],['published','منتشرشده','↗'],['rejected','ردشده','×'],['dismissed','کنارگذاشته‌شده','⊘'],['missing-image','بدون تصویر','▧']].forEach(function(row){
  var b=el('button','anie-filter'+(state.filter===row[0]?' is-active':''));b.type='button';b.dataset.filter=row[0];
  b.append(el('span','anie-filter-icon',row[2]),el('span','anie-filter-name',row[1]),el('span','anie-filter-count',faNum(filterValue(row[0]))));box.append(b);
 });
};
qualityChecks=function(item){
 var host='';try{host=new URL(item.source_url||item.source_post_url||'',location.href).hostname.toLowerCase()}catch(e){}
 var official=['aee.medu.gov.ir','www.aee.medu.gov.ir','sce.ir','www.sce.ir','medu.gov.ir','www.medu.gov.ir'].includes(host);
 var checks=[
  {label:'پیوند یکی از منابع تخصصی موجود است',ok:official,weight:16},
  {label:'متن اولیهٔ منبع قابل بررسی است',ok:String(item.original_text||'').trim().length>=160,weight:14},
  {label:'عنوان خبر کامل و مشخص است',ok:String(item.ai_title||'').trim().length>=15,weight:12},
  {label:'خلاصهٔ خبری مستقل آماده شده است',ok:String(item.ai_summary||'').trim().length>=60,weight:14},
  {label:'متن کامل خبر به‌اندازهٔ کافی تهیه شده است',ok:String(item.ai_content||'').trim().length>=250,weight:18},
  {label:'دسته‌بندی معتبر تعیین شده است',ok:CATEGORIES.indexOf(item.ai_category)>=0,weight:10},
  {label:'تصویر رسمی از صفحهٔ منبع دریافت شده است',ok:mediaKind(item)==='source'&&!!safeImage(item),weight:10},
  {label:'زمان انتشار منبع ثبت شده است',ok:!!item.source_published_at,weight:6}
 ];
 var total=checks.reduce(function(s,c){return s+(c.ok?c.weight:0)},0);return {score:total,checks:checks};
};
var _anieRenderList=renderList;
renderList=function(){
 var box=root.querySelector('[data-news-engine-list]');if(!box)return;box.replaceChildren();
 var all=filteredItems(),pages=Math.max(1,Math.ceil(all.length/PAGE_SIZE));
 state.page=Math.max(1,Math.min(state.page,pages));
 var start=(state.page-1)*PAGE_SIZE,items=all.slice(start,start+PAGE_SIZE);
 var count=root.querySelector('[data-news-engine-count]');if(count)count.textContent=faNum(all.length)+' مورد';
 var page=root.querySelector('[data-news-page-indicator]');if(page)page.textContent='صفحهٔ '+faNum(state.page)+' از '+faNum(pages);
 var prev=root.querySelector('[data-page="prev"]'),next=root.querySelector('[data-page="next"]');
 if(prev)prev.disabled=state.page<=1;if(next)next.disabled=state.page>=pages;
 if(!items.length){var empty=el('div','anie-empty');empty.append(el('span','anie-empty-symbol','⌕'),el('strong','','نتیجه‌ای پیدا نشد'),el('small','',state.filter==='dismissed'?'پیشنهادی کنار گذاشته نشده است.':state.search?'عبارت جست‌وجو یا فیلترها را تغییر دهید.':'در این بخش خبری وجود ندارد.'));box.append(empty);return}
 items.forEach(function(item){
  var card=el('article','anie-item'+(state.selectedId===item.id?' is-selected':''));card.dataset.id=item.id;card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','بررسی خبر: '+(item.ai_title||item.original_title||'خبر'));
  card.addEventListener('click',function(e){if(e.target.closest('[data-action]'))return;state.selectedId=item.id;renderList();renderEditor(item)});
  card.addEventListener('keydown',function(e){if((e.key==='Enter'||e.key===' ')&&e.target===card){e.preventDefault();state.selectedId=item.id;renderList();renderEditor(item)}});
  var visual=el('span','anie-item-visual');appendOfficialImage(visual,item);
  var importance=Number(item.ai_importance||2);visual.append(el('span','anie-priority anie-priority-'+importance,importance>=4?'مهم':importance===3?'ویژه':'خبر'));
  var body=el('span','anie-item-body');body.append(el('strong','anie-item-title',item.ai_title||item.original_title||'خبر بدون عنوان'));body.append(el('span','anie-item-summary',item.ai_summary||item.original_text||'خلاصه‌ای ثبت نشده است.'));
  var meta=el('span','anie-item-meta');meta.append(el('span','',item.ai_category||'بدون دسته‌بندی'),el('span','',faDate(item.source_published_at||item.collected_at||item.created_at,false)));body.append(meta);
  var footer=el('span','anie-item-footer');footer.append(el('span','anie-status anie-status-'+item.status,statusLabel(item.status)));
  footer.append(el('span','anie-image-state '+(item.cover_image_url||item.source_image_url?'has-image':'no-image'),mediaKind(item)==='source'?'تصویر رسمی':'بدون عکس رسمی'));
  if(!['published','rejected','dismissed'].includes(item.status)){
   var cancel=el('button','anie-dismiss-button','لغو پیشنهاد');cancel.type='button';cancel.dataset.action='dismiss';cancel.setAttribute('aria-label','لغو پیشنهاد '+(item.ai_title||item.original_title||'خبر'));
   cancel.addEventListener('click',async function(e){e.preventDefault();e.stopPropagation();if(!confirm('این پیشنهاد از صف اصلی کنار گذاشته شود؟ خبر حذف نمی‌شود و امکان بازگردانی آن وجود دارد.'))return;setBusy(cancel,true,'در حال لغو…');try{await call('dismiss',{id:item.id});if(state.selectedId===item.id)state.selectedId=null;await reload();setMessage('پیشنهاد کنار گذاشته شد؛ از فیلتر «کنارگذاشته‌شده» قابل بازگردانی است.','success')}catch(err){setMessage(err.message||'لغو پیشنهاد انجام نشد.','error')}finally{setBusy(cancel,false,'لغو پیشنهاد')}});
   footer.append(cancel);
  }
  card.append(visual,body,footer);box.append(card);
 });
};
var _anieRenderEditor=renderEditor;
renderEditor=function(item){
 _anieRenderEditor(item);
 if(!item||!root)return;
 var editor=root.querySelector('[data-news-engine-editor]'),form=editor.querySelector('[data-editor-form]'),actions=editor.querySelector('.anie-editor-actions');
 if(!actions)return;
 if(form){
  var select=form.querySelector('[name="ai_category"]');
  if(select&&item.ai_category&&Array.from(select.options).every(function(o){return o.value!==item.ai_category})){var legacy=document.createElement('option');legacy.value=item.ai_category;legacy.textContent=item.ai_category+' · دستهٔ قدیمی';select.append(legacy);select.value=item.ai_category}
 }
 var meta=editor.querySelector('.anie-meta-strip');if(meta&&meta.firstElementChild)meta.firstElementChild.textContent='منبع: '+(item.source_name||'منبع رسمی آموزشی');
 var original=editor.querySelector('.anie-original summary');if(original)original.textContent='مشاهدهٔ متن اولیهٔ منبع';
 var sourceCopy=editor.querySelector('.anie-source-copy span');if(sourceCopy&&!item.source_name)sourceCopy.textContent='منبع رسمی تخصصی آموزشی';
 if(item.status==='dismissed'){
  actions.querySelectorAll('button').forEach(function(b){b.disabled=true});
  if(form)form.querySelectorAll('input,textarea,select').forEach(function(x){x.disabled=true});
  var pub=actions.querySelector('[data-action="publish"]');if(pub)pub.disabled=true;
  var restore=makeButton('بازگردانی پیشنهاد','restore','anie-btn-soft');restore.disabled=false;
  restore.addEventListener('click',async function(e){e.preventDefault();e.stopPropagation();setBusy(restore,true,'در حال بازگردانی…');try{await call('restore',{id:item.id});await reload(item.id);setMessage('پیشنهاد به صف بررسی بازگشت.','success')}catch(err){setMessage(err.message||'بازگردانی پیشنهاد انجام نشد.','error')}finally{setBusy(restore,false,'بازگردانی پیشنهاد')}});
  actions.append(restore);
  var note=el('div','anie-note','این پیشنهاد کنار گذاشته شده و منتشر نمی‌شود. برای بازگرداندن آن از دکمهٔ «بازگردانی پیشنهاد» استفاده کنید.');editor.insertBefore(note,actions);
 }else if(!['published','rejected'].includes(item.status)){
  var dismiss=makeButton('لغو پیشنهاد','dismiss','anie-btn-ghost');
  dismiss.addEventListener('click',async function(e){e.preventDefault();e.stopPropagation();if(!confirm('این پیشنهاد کنار گذاشته شود؟ بعداً قابل بازگردانی است.'))return;setBusy(dismiss,true,'در حال لغو…');try{await call('dismiss',{id:item.id});state.selectedId=null;await reload();setMessage('پیشنهاد کنار گذاشته شد.','success')}catch(err){setMessage(err.message||'لغو پیشنهاد انجام نشد.','error')}finally{setBusy(dismiss,false,'لغو پیشنهاد')}});
  actions.insertBefore(dismiss,actions.querySelector('[data-action="publish"]')||null);
 }
};

var _anieHandleClick=handleClick;
handleClick=async function(e){
 var manualButton=e.target.closest('[data-action="manual-import"]');
 if(!manualButton)return _anieHandleClick(e);
 e.preventDefault();e.stopPropagation();
 var form=root&&root.querySelector('[data-anie-manual-import]');
 if(!form){setMessage("فرم ورود دستی در دسترس نیست.","error");return}
 var value=function(selector){var field=form.querySelector(selector);return field?String(field.value||"").trim():""};
 var sourceKey=value("[data-manual-source]"),sourceUrl=value("[data-manual-url]"),title=value("[data-manual-title]"),body=value("[data-manual-text]"),rawDate=value("[data-manual-date]");
 if(!sourceUrl||!title||!body){setMessage("منبع، پیوند، عنوان و متن خبر را کامل کنید.","error");return}
 if(body.length<120){setMessage("متن خبر باید حداقل ۱۲۰ نویسه باشد.","error");return}
 var publishedAt="";
 if(rawDate){var parsed=new Date(rawDate);if(Number.isNaN(parsed.getTime())){setMessage("تاریخ انتشار معتبر نیست.","error");return}publishedAt=parsed.toISOString()}
 setBusy(manualButton,true,"در حال ثبت و پردازش…");
 setMessage("در حال کنترل دامنهٔ رسمی، جلوگیری از تکرار و آماده‌سازی پیش‌نویس…","info");
 try{
  var result=await call("import_manual",{source_key:sourceKey,source_url:sourceUrl,original_title:title,original_text:body,source_published_at:publishedAt});
  var item=result&&result.item||null;
  state.filter=result&&result.processed?"draft":"error";
  state.page=1;
  await reload(item&&item.id||null);
  if(result&&result.processed)setMessage("خبر از پیوند رسمی وارد شد و پیش‌نویس هوشمند آن آمادهٔ بررسی است. هیچ خبری خودکار منتشر نشد.","success");
  else setMessage("خبر در صندوق ثبت شد، اما پردازش هوش مصنوعی کامل نشد؛ مورد را در بخش «نیازمند رسیدگی» بررسی کنید.","warning");
 }catch(err){setMessage(err.message||"ورود خبر رسمی ناموفق بود.","error")}
 finally{setBusy(manualButton,false,"ثبت در صندوق و آماده‌سازی با هوش مصنوعی")}
};

var _anieBuildPanel=buildPanel;
buildPanel=function(){
 var panel=_anieBuildPanel();
 var card=panel.querySelector('.anie-source-card');
 if(card){card.replaceChildren();var icon=el('span','anie-source-card-icon','◎'),body=el('div','');body.append(el('strong','','منابع رسمی تخصصی'),el('small','','فقط خبرهای سنجش، مصوبات شورا و آموزش از راه دور'));var a=el('a','','مرکز ارزشیابی آموزش‌وپرورش ↗');a.href='https://aee.medu.gov.ir';a.target='_blank';a.rel='noopener noreferrer';var b=el('a','','شورای عالی آموزش‌وپرورش ↗');b.href='https://sce.ir';b.target='_blank';b.rel='noopener noreferrer';var c=el('a','','اخبار موضوعی آموزش از راه دور ↗');c.href='https://medu.gov.ir/fa';c.target='_blank';c.rel='noopener noreferrer';body.append(a,b,c);card.append(icon,body)}
 var categorySelect=panel.querySelector('[data-news-category]');
 if(categorySelect){categorySelect.replaceChildren();var all=el('option','','همهٔ دسته‌ها');all.value='all';categorySelect.append(all);CATEGORIES.forEach(function(label){var o=el('option','',label);o.value=label;categorySelect.append(o)})}
 var manualBox=panel.querySelector('[data-anie-manual-import]');
 if(!manualBox){
  var pageHeading=panel.querySelector('.anie-page-heading');
  if(pageHeading){
   manualBox=el('details','anie-manual-import');
   manualBox.setAttribute('data-anie-manual-import','');
   manualBox.innerHTML='<summary>ورود دستی از خبر رسمی <span>مسیر جایگزین هنگام قطع دسترسی سرور به منابع</span></summary><div class="anie-manual-note">فقط خبرهای مرتبط از سه منبع مجاز را وارد کنید. پیوند باید متعلق به دامنهٔ رسمی باشد؛ متن را از همان خبر کپی کنید. این روش تصویر تولید نمی‌کند و انتشار عمومی همچنان به تأیید مدیر نیاز دارد.</div><div class="anie-manual-grid"><label>منبع رسمی<select class="anie-input" data-manual-source><option value="aee">مرکز ارزشیابی و تضمین کیفیت</option><option value="sce">شورای عالی آموزش‌وپرورش</option><option value="distance">خبرهای آموزش از راه دور و مدارس مجازی</option></select></label><label>تاریخ انتشار (اختیاری)<input class="anie-input" type="datetime-local" data-manual-date></label><label class="is-full">پیوند دقیق خبر رسمی<input class="anie-input" type="url" data-manual-url placeholder="https://..."></label><label class="is-full">عنوان اصلی خبر<input class="anie-input" type="text" maxlength="250" data-manual-title placeholder="عنوان درج‌شده در صفحهٔ رسمی"></label><label class="is-full">متن خبر از همان منبع<textarea class="anie-input" rows="6" maxlength="17000" data-manual-text placeholder="متن خبر را از صفحهٔ رسمی کپی کنید؛ حداقل ۱۲۰ نویسه."></textarea></label></div><div class="anie-manual-actions"><button type="button" class="anie-btn anie-btn-primary" data-action="manual-import">ثبت در صندوق و آماده‌سازی با هوش مصنوعی</button><small>پیش از انتشار، لینک و متن در پنل مدیریت قابل بازبینی هستند.</small></div>';
   pageHeading.insertAdjacentElement('afterend',manualBox);
  }
 }
 var footer=panel.querySelector('.anie-footer span:last-child');if(footer)footer.textContent='مرکز ارزشیابی · شورای عالی آموزش‌وپرورش · آموزش از راه دور · تأیید انسانی';
 return panel;
};
var _anieRenderSettings=renderSettings;
renderSettings=function(){_anieRenderSettings();var source=root&&root.querySelector('[data-news-engine-source-state]');if(source)source.textContent='منابع: مرکز سنجش، شورای عالی و آموزش از راه دور'};

})();