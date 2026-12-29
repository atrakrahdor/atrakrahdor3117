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
function makeButton(label,action,cls){var b=el('button','anie-btn '+cls,label);b.type='button';b.dataset.action=action;return b}
function renderEditor(item){
 var editor=root.querySelector('[data-news-engine-editor]');editor.replaceChildren();
 if(!item){
  editor.classList.add('is-empty');
  var empty=el('div','anie-empty-editor');
  empty.append(el('span','anie-empty-symbol','✦'),el('strong','','یک خبر را برای بررسی انتخاب کنید'),el('small','','پیش‌نویس را از فهرست انتخاب کنید تا منبع، متن اصلی و خروجی هوش مصنوعی را بخوانید.'));
  editor.append(empty);return;
 }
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
 var sourceText=el('div','anie-source-copy');
 sourceText.append(el('strong','','منبع اصلی خبر'),el('span','',item.source_name||'منبع رسمی آموزشی'));
 var sourceLink=el('a','anie-source-link','بازکردن منبع اصلی ↗');
 sourceLink.href=safeSource(item);sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';
 sourceText.append(sourceLink);source.append(sourceText);editor.append(source);
 var quality=qualityChecks(item),qbox=el('section','anie-quality');
 var qhead=el('div','anie-quality-head'),qtitle=el('div','');
 qtitle.append(el('strong','','چک‌لیست آمادگی انتشار'));qhead.append(qtitle,el('strong','anie-quality-score',faNum(quality.score)+'٪'));
 qbox.append(qhead);
 var meter=el('div','anie-quality-meter'),fill=el('span','');fill.style.width=quality.score+'%';meter.append(fill);qbox.append(meter);
 var checks=el('div','anie-quality-checks');
 quality.checks.forEach(function(c){var node=el('span','anie-quality-check '+(c.ok?'is-ok':'is-pending'));node.append(el('span','',c.ok?'✓':'○'),el('span','',c.label));checks.append(node)});
 qbox.append(checks,el('p','anie-quality-note','این شاخص فقط کامل‌بودن اجزای خبر را می‌سنجد؛ صحت ادعاها باید با متن منبع بررسی شود.'));
 editor.append(qbox);
 var preview=el('div','anie-image-preview'),officialImage=safeImage(item);
 if(officialImage){
  var image=el('img','');image.alt='تصویر رسمی خبر';image.loading='lazy';image.referrerPolicy='no-referrer';image.src=officialImage;
  image.onerror=function(){this.remove();preview.classList.add('is-no-image')};preview.append(image);
 }else preview.classList.add('is-no-image');
 editor.append(buildEditorImageControls(item));
 var imageInfo=el('div','anie-image-info');
 var adminSuppliedImage=Boolean(item.raw_payload&&item.raw_payload.image_origin==="admin_supplied");
 imageInfo.append(el('strong','',officialImage?(adminSuppliedImage?'تصویر افزوده‌شده توسط مدیر':'تصویر رسمی صفحهٔ خبر'):'تصویر رسمی موجود نیست'),el('small','',officialImage?(adminSuppliedImage?'این تصویر با پیوند یا بارگذاری مدیر به خبر متصل شده است.':'این پیوند تصویر از فرادادهٔ صفحهٔ رسمی خبر دریافت شده است.'):'برای جلوگیری از نمایش تصویر ساختگی، این خبر بدون عکس می‌ماند.'));
 preview.append(imageInfo);editor.append(preview);
 var facts=el('div','anie-readonly-facts');
 facts.append(readonlyField('دسته‌بندی',item.ai_category||'سایر موضوعات مرتبط'));
 facts.append(readonlyField('درجهٔ اهمیت',(['عادی','معمولی','مهم','خیلی مهم','فوری'][Math.max(1,Math.min(5,Number(item.ai_importance||2)))-1]||'معمولی')));
 if(Array.isArray(item.ai_tags)&&item.ai_tags.length)facts.append(readonlyField('برچسب‌ها',item.ai_tags.join('، ')));
 editor.append(facts);
 editor.append(readonlyField('عنوان نهایی خبر',item.ai_title||item.original_title||'عنوان ثبت نشده'));
 editor.append(readonlyField('خلاصهٔ خبر',item.ai_summary||'خلاصه‌ای ثبت نشده است.'));
 editor.append(readonlyField('متن کامل خبر',item.ai_content||item.original_text||'متن خبر ثبت نشده است.','is-long'));
 var original=el('details','anie-original');
 original.append(el('summary','','مشاهدهٔ متن اولیهٔ منبع'),el('p','',item.original_text||'متن اولیه ثبت نشده است.'));
 editor.append(original);
 if(item.ai_error){var error=el('div','anie-note is-error');error.textContent='خطای آخر پردازش: '+item.ai_error;editor.append(error)}
 if(item.admin_notes){var note=el('div','anie-note');note.textContent='یادداشت سامانه: '+item.admin_notes;editor.append(note)}
 var actions=el('div','anie-editor-actions');
 actions.append(makeButton('دریافت تصویر از صفحهٔ رسمی','retry_cover','anie-btn-ghost'));
 actions.append(makeButton('رد خبر','reject','anie-btn-danger'));
 var publishButton=makeButton(item.status==='published'?'قبلاً منتشر شده':'تأیید و انتشار','publish','anie-btn-primary');
 publishButton.disabled=item.status==='published'||item.status==='dismissed'||item.status==='rejected';
 actions.append(publishButton);editor.append(actions);
 if(item.status==='published'){
  editor.insertBefore(el('div','anie-note','این خبر قبلاً در بخش عمومی منتشر شده است.'),actions);
  actions.querySelectorAll('button').forEach(function(control){control.disabled=true});
 }else if(item.status==='dismissed'||item.status==='rejected'){
  actions.querySelectorAll('button').forEach(function(control){control.disabled=true});
 }
}
function readonlyField(label,value,extraClass){
 var box=el('section','anie-readonly-field'+(extraClass?' '+extraClass:''));
 box.append(el('span','anie-field-label',label));
 box.append(el('div','anie-readonly-content',value||'—'));
 return box;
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
 if(action==='publish'){
  if(!confirm('این پیش‌نویس بدون ویرایش، با همین عنوان و متن در اخبار عمومی اترک منتشر شود؟'))return;
  setBusy(btn,true,'در حال انتشار…');
  try{
   await call('publish',{id:item.id});
   await reload(item.id);
   setMessage('پیش‌نویس تأییدشده با موفقیت در اخبار عمومی اترک منتشر شد.','success');
  }catch(err){setMessage(err.message||'انتشار خبر ناموفق بود.','error')}
  finally{setBusy(btn,false,'تأیید و انتشار')}
  return;
 }
 if(action==='retry_cover'){
  setBusy(btn,true,'در حال بررسی پیوند تصویر رسمی…');
  try{
   var result=await call('retry_cover',{id:item.id});await reload(item.id);
   if(result.kind==='source')setMessage('تصویر از صفحهٔ رسمی خبر دریافت و ذخیره شد.','success');
   else if(result.kind==='none')setMessage(result.message||'در HTML قابل‌دسترسی صفحهٔ رسمی، تصویر شاخص پیدا نشد.','warning');
   else setMessage('خواندن صفحهٔ رسمی برای بازیابی تصویر ناموفق بود: '+(result.error||'خطای نامشخص'),'error');
  }catch(err){setMessage(err.message||'بازیابی تصویر از صفحهٔ رسمی ناموفق بود.','error')}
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


var NEWS_STORAGE_URL="https://ynbtegberxjesxvjevoi.supabase.co";
var NEWS_STORAGE_BUCKET="site-media";
var NEWS_STORAGE_LIMIT=5*1024*1024;
function safeManualImageUrl(raw){
 try{var u=new URL(String(raw||"").trim());return u.protocol==="https:"&&!u.username&&!u.password?u.toString():""}catch(e){return ""}
}
function previewManualImage(scope,urlSelector,previewSelector,statusSelector,urlOverride){
 var field=scope&&scope.querySelector(urlSelector);
 var url=String(urlOverride!==undefined?urlOverride:(field&&field.value)||"").trim();
 var preview=scope&&scope.querySelector(previewSelector),status=scope&&scope.querySelector(statusSelector);
 if(!preview)return;
 var img=preview.querySelector("img");
 if(preview.dataset.objectUrl){try{URL.revokeObjectURL(preview.dataset.objectUrl)}catch(e){}delete preview.dataset.objectUrl}
 if(!url){preview.hidden=true;if(img)img.removeAttribute("src");if(status)status.textContent="";return}
 preview.hidden=false;
 if(img){img.onload=function(){if(status)status.textContent="پیش‌نمایش تصویر آماده است."};img.onerror=function(){if(status)status.textContent="تصویر از این پیوند بارگذاری نشد؛ لینک مستقیم تصویر را بررسی کنید."};img.referrerPolicy="no-referrer";img.src=url}
}
function manualRandomId(){
 try{if(window.crypto&&typeof window.crypto.randomUUID==="function")return window.crypto.randomUUID()}catch(e){}
 return Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,14);
}
async function validateNewsImageFile(file){
 if(!file)throw new Error("ابتدا فایل تصویر را انتخاب کنید.");
 var allowed={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
 if(!allowed[file.type])throw new Error("فقط تصویرهای JPG، PNG یا WEBP پذیرفته می‌شوند.");
 if(file.size<1||file.size>NEWS_STORAGE_LIMIT)throw new Error("حجم تصویر باید حداکثر ۵ مگابایت باشد.");
 var b=new Uint8Array(await file.slice(0,12).arrayBuffer()),valid=false;
 if(file.type==="image/jpeg")valid=b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255;
 if(file.type==="image/png")valid=b.length>=8&&b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71&&b[4]===13&&b[5]===10&&b[6]===26&&b[7]===10;
 if(file.type==="image/webp")valid=b.length>=12&&String.fromCharCode.apply(null,Array.from(b.slice(0,4)))==="RIFF"&&String.fromCharCode.apply(null,Array.from(b.slice(8,12)))==="WEBP";
 if(!valid)throw new Error("محتوای فایل با نوع تصویر انتخاب‌شده مطابقت ندارد.");
 return allowed[file.type];
}
function encodedStoragePath(path){return path.split("/").map(encodeURIComponent).join("/")}
function imageUploadUrl(path){return NEWS_STORAGE_URL+"/storage/v1/object/"+NEWS_STORAGE_BUCKET+"/"+encodedStoragePath(path)}
function imagePublicUrl(path){return NEWS_STORAGE_URL+"/storage/v1/object/public/"+NEWS_STORAGE_BUCKET+"/"+encodedStoragePath(path)}
async function uploadNewsImage(scope,button,config){
 var fileField=scope&&scope.querySelector(config.file),urlField=scope&&scope.querySelector(config.url),status=scope&&scope.querySelector(config.status);
 var file=fileField&&fileField.files&&fileField.files[0];
 if(!file)throw new Error("ابتدا فایل تصویر را انتخاب کنید.");
 var ext=await validateNewsImageFile(file);
 if(!adminOn())throw new Error("برای بارگذاری تصویر باید وارد حساب مدیریت باشید.");
 if(typeof window.getSupabaseWriteHeaders!=="function")throw new Error("نشست امن مدیریت برای بارگذاری در دسترس نیست.");
 var headers=window.getSupabaseWriteHeaders()||{};
 if(!headers.apikey||!headers.Authorization)throw new Error("نشست مدیر برای بارگذاری تصویر معتبر نیست؛ دوباره وارد مدیریت شوید.");
 delete headers.Prefer;
 headers["Content-Type"]=file.type;
 headers["x-upsert"]="false";
 var path="news/manual/"+new Date().toISOString().slice(0,10)+"/"+manualRandomId()+"."+ext;
 setBusy(button,true,"در حال بارگذاری…");
 if(status)status.textContent="در حال بارگذاری امن تصویر در فضای رسانهٔ اترک…";
 try{
  var response=await fetch(imageUploadUrl(path),{method:"POST",headers:headers,body:file,cache:"no-store"});
  if(!response.ok){var detail=await response.text().catch(function(){return ""});throw new Error("بارگذاری تصویر ناموفق بود ("+response.status+"). "+detail.slice(0,240))}
  var publicUrl=imagePublicUrl(path);
  if(urlField)urlField.value=publicUrl;
  if(fileField)fileField.value="";
  previewManualImage(scope,config.url,config.preview,config.status,publicUrl);
  if(status)status.textContent="تصویر در فضای اترک ذخیره شد؛ لینک آن به خبر متصل است.";
  return publicUrl;
 }finally{setBusy(button,false,config.buttonLabel||"بارگذاری تصویر")}
}
function imageInputEvents(panel){
 if(panel.dataset.anieImageEvents==="1")return;
 panel.dataset.anieImageEvents="1";
 panel.addEventListener("input",function(e){
  if(e.target.matches("[data-manual-image-url]"))previewManualImage(panel,"[data-manual-image-url]","[data-manual-image-preview]","[data-manual-image-status]");
  if(e.target.matches("[data-editor-image-url]")){var box=e.target.closest("[data-editor-image-controls]");previewManualImage(box,"[data-editor-image-url]","[data-editor-image-preview]","[data-editor-image-status]")}
 });
 panel.addEventListener("change",function(e){
  var field=e.target;
  if(!field.matches("[data-manual-image-file],[data-editor-image-file]"))return;
  var manual=field.matches("[data-manual-image-file]");
  var urlSel=manual?"[data-manual-image-url]":"[data-editor-image-url]";
  var previewSel=manual?"[data-manual-image-preview]":"[data-editor-image-preview]";
  var statusSel=manual?"[data-manual-image-status]":"[data-editor-image-status]";
  var scope=manual?panel:(field.closest("[data-editor-image-controls]")||panel);
  var urlField=scope.querySelector(urlSel);
  if(urlField)urlField.value="";
  var file=field.files&&field.files[0];
  if(!file){previewManualImage(scope,urlSel,previewSel,statusSel,"");return}
  var preview=scope.querySelector(previewSel);
  if(preview&&preview.dataset.objectUrl){try{URL.revokeObjectURL(preview.dataset.objectUrl)}catch(e){}delete preview.dataset.objectUrl}
  var objectUrl=URL.createObjectURL(file);
  previewManualImage(scope,urlSel,previewSel,statusSel,objectUrl);
  if(preview)preview.dataset.objectUrl=objectUrl;
  var status=scope.querySelector(statusSel);
  if(status)status.textContent="پیش‌نمایش موقت؛ برای ذخیره روی دکمهٔ بارگذاری تصویر بزنید.";
 });
}
function buildEditorImageControls(item){
 var box=el("section","anie-image-controls");box.dataset.editorImageControls="1";
 box.append(el("strong","anie-image-controls-title","تصویر خبر"));
 var linkLabel=el("label","anie-image-field");linkLabel.append(el("span","anie-field-label","پیوند مستقیم تصویر"));
 var input=el("input","anie-input");input.type="url";input.placeholder="https://example.com/image.jpg";input.value=safeImage(item)||"";input.dataset.editorImageUrl="1";linkLabel.append(input);box.append(linkLabel);
 var uploadRow=el("div","anie-image-upload-row");
 var fileLabel=el("label","anie-image-field");fileLabel.append(el("span","anie-field-label","یا انتخاب فایل تصویر"));
 var file=el("input","anie-input");file.type="file";file.accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";file.dataset.editorImageFile="1";fileLabel.append(file);
 var upload=el("button","anie-btn anie-btn-ghost","بارگذاری تصویر در اترک");upload.type="button";upload.dataset.action="editor-upload-image";
 uploadRow.append(fileLabel,upload);box.append(uploadRow);
 var preview=el("div","anie-inline-image-preview");preview.dataset.editorImagePreview="1";preview.hidden=!safeImage(item);
 var image=el("img","");image.alt="پیش‌نمایش تصویر خبر";image.loading="lazy";image.referrerPolicy="no-referrer";
 if(safeImage(item))image.src=safeImage(item);
 var status=el("small","anie-image-status","");status.dataset.editorImageStatus="1";status.textContent=safeImage(item)?"تصویر فعلی خبر":"هنوز تصویری انتخاب نشده است.";
 preview.append(image,status);box.append(preview);
 var actions=el("div","anie-image-actions");
 var save=el("button","anie-btn anie-btn-secondary","ثبت تصویر برای این خبر");save.type="button";save.dataset.action="save-news-image";
 var clear=el("button","anie-btn anie-btn-ghost","حذف تصویر");clear.type="button";clear.dataset.action="clear-news-image";
 actions.append(save,clear);box.append(actions);
 var locked=["published","rejected","dismissed"].includes(item.status);
 if(locked)box.querySelectorAll("input,button").forEach(function(x){x.disabled=true});
 return box;
}

var _anieHandleClick=handleClick;
handleClick=async function(e){
 var uploadManual=e.target.closest('[data-action="manual-upload-image"]');
 var uploadEditor=e.target.closest('[data-action="editor-upload-image"]');
 if(uploadManual||uploadEditor){
  e.preventDefault();e.stopPropagation();
  var isManual=!!uploadManual,scope=isManual?(root&&root.querySelector('[data-anie-manual-import]')):(root&&root.querySelector('[data-editor-image-controls]'));
  try{
   var fileSel=isManual?"[data-manual-image-file]":"[data-editor-image-file]";
   var urlSel=isManual?"[data-manual-image-url]":"[data-editor-image-url]";
   var previewSel=isManual?"[data-manual-image-preview]":"[data-editor-image-preview]";
   var statusSel=isManual?"[data-manual-image-status]":"[data-editor-image-status]";
   await uploadNewsImage(scope,isManual?uploadManual:uploadEditor,{file:fileSel,url:urlSel,preview:previewSel,status:statusSel,buttonLabel:"بارگذاری تصویر"});
  }catch(err){setMessage(err.message||"بارگذاری تصویر انجام نشد.","error")}
  return;
 }
 var saveImage=e.target.closest('[data-action="save-news-image"]');
 var clearImage=e.target.closest('[data-action="clear-news-image"]');
 if(saveImage||clearImage){
  e.preventDefault();e.stopPropagation();
  var selected=state.items.find(function(x){return x.id===state.selectedId});
  if(!selected){setMessage("ابتدا یک پیشنهاد را انتخاب کنید.","error");return}
  var editorBox=root.querySelector('[data-editor-image-controls]');
  var imageUrl=clearImage?"":String(editorBox&&editorBox.querySelector('[data-editor-image-url]')&&editorBox.querySelector('[data-editor-image-url]').value||"").trim();
  if(imageUrl&&!safeManualImageUrl(imageUrl)){setMessage("پیوند تصویر باید یک نشانی مستقیم HTTPS باشد.","error");return}
  setBusy(saveImage||clearImage,true,clearImage?"در حال حذف تصویر…":"در حال ثبت تصویر…");
  try{
   await call("set_image",{id:selected.id,image_url:imageUrl});
   await reload(selected.id);
   setMessage(imageUrl?"تصویر خبر ذخیره شد؛ متن خبر بدون تغییر باقی ماند.":"تصویر خبر حذف شد؛ متن خبر بدون تغییر باقی ماند.","success");
  }catch(err){setMessage(err.message||"ثبت تصویر انجام نشد.","error")}
  finally{setBusy(saveImage||clearImage,false,clearImage?"حذف تصویر":"ثبت تصویر برای این خبر")}
  return;
 }
 var manualButton=e.target.closest('[data-action="manual-import"]');
 if(!manualButton)return _anieHandleClick(e);
 e.preventDefault();e.stopPropagation();
 var form=root&&root.querySelector('[data-anie-manual-import]');
 if(!form){setMessage("فرم ورود دستی در دسترس نیست.","error");return}
 var value=function(selector){var field=form.querySelector(selector);return field?String(field.value||"").trim():""};
 var sourceKey=value("[data-manual-source]"),sourceUrl=value("[data-manual-url]"),title=value("[data-manual-title]"),body=value("[data-manual-text]"),rawDate=value("[data-manual-date]"),imageUrl=value("[data-manual-image-url]");
 if(!sourceUrl||!title||!body){setMessage("منبع، پیوند، عنوان و متن خبر را کامل کنید.","error");return}
 if(body.length<120){setMessage("متن خبر باید حداقل ۱۲۰ نویسه باشد.","error");return}
 var publishedAt="";
 if(rawDate){var parsed=new Date(rawDate);if(Number.isNaN(parsed.getTime())){setMessage("تاریخ انتشار معتبر نیست.","error");return}publishedAt=parsed.toISOString()}
 if(imageUrl&&!safeManualImageUrl(imageUrl)){setMessage("پیوند تصویر باید یک نشانی مستقیم HTTPS باشد.","error");return}
 var selectedImageFile=form.querySelector("[data-manual-image-file]");
 setBusy(manualButton,true,"در حال ثبت و پردازش…");
 setMessage("در حال کنترل دامنهٔ رسمی، جلوگیری از تکرار و آماده‌سازی پیش‌نویس…","info");
 try{
  if(!imageUrl&&selectedImageFile&&selectedImageFile.files&&selectedImageFile.files[0])imageUrl=await uploadNewsImage(form,manualButton,{file:"[data-manual-image-file]",url:"[data-manual-image-url]",preview:"[data-manual-image-preview]",status:"[data-manual-image-status]",buttonLabel:"ثبت در صندوق و آماده‌سازی با هوش مصنوعی"});
  var result=await call("import_manual",{source_key:sourceKey,source_url:sourceUrl,original_title:title,original_text:body,source_published_at:publishedAt,source_image_url:imageUrl});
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
   manualBox.innerHTML='<summary>ورود دستی از خبر رسمی <span>مسیر جایگزین هنگام قطع دسترسی سرور به منابع</span></summary><div class="anie-manual-note">فقط خبرهای مرتبط از سه منبع مجاز را وارد کنید. پیوند باید متعلق به دامنهٔ رسمی باشد؛ متن را از همان خبر کپی کنید. تصویر را می‌توانید با لینک مستقیم HTTPS یا با بارگذاری فایل اضافه کنید. انتشار عمومی همچنان به تأیید مدیر نیاز دارد.</div><div class="anie-manual-grid"><label>منبع رسمی<select class="anie-input" data-manual-source><option value="aee">مرکز ارزشیابی و تضمین کیفیت</option><option value="sce">شورای عالی آموزش‌وپرورش</option><option value="distance">خبرهای آموزش از راه دور و مدارس مجازی</option></select></label><label>تاریخ انتشار (اختیاری)<input class="anie-input" type="datetime-local" data-manual-date></label><label class="is-full">پیوند دقیق خبر رسمی<input class="anie-input" type="url" data-manual-url placeholder="https://..."></label><label class="is-full">عنوان اصلی خبر<input class="anie-input" type="text" maxlength="250" data-manual-title placeholder="عنوان درج‌شده در صفحهٔ رسمی"></label><label class="is-full">متن خبر از همان منبع<textarea class="anie-input" rows="6" maxlength="17000" data-manual-text placeholder="متن خبر را از صفحهٔ رسمی کپی کنید؛ حداقل ۱۲۰ نویسه."></textarea></label><label class="is-full">پیوند مستقیم تصویر (اختیاری)<input class="anie-input" type="url" data-manual-image-url placeholder="https://.../news-image.jpg"></label><div class="anie-manual-image-upload is-full"><label class="anie-image-field">یا فایل تصویر را انتخاب کنید<input class="anie-input" type="file" data-manual-image-file accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"></label><div class="anie-image-upload-row"><button type="button" class="anie-btn anie-btn-ghost" data-action="manual-upload-image">بارگذاری تصویر در فضای اترک</button><small data-manual-image-status>JPG، PNG یا WEBP · حداکثر ۵ مگابایت</small></div><div class="anie-inline-image-preview" data-manual-image-preview hidden><img alt="پیش‌نمایش تصویر خبر" loading="lazy" referrerpolicy="no-referrer"><small>پیش‌نمایش تصویر</small></div></div></div><div class="anie-manual-actions"><button type="button" class="anie-btn anie-btn-primary" data-action="manual-import">ثبت در صندوق و آماده‌سازی با هوش مصنوعی</button><small>پیش از انتشار، لینک و متن در پنل مدیریت قابل بازبینی هستند.</small></div>';
   pageHeading.insertAdjacentElement('afterend',manualBox);
  }
 }
 var footer=panel.querySelector('.anie-footer span:last-child');if(footer)footer.textContent='مرکز ارزشیابی · شورای عالی آموزش‌وپرورش · آموزش از راه دور · تأیید انسانی';
 imageInputEvents(panel);
 return panel;
};
var _anieRenderSettings=renderSettings;
renderSettings=function(){_anieRenderSettings();var source=root&&root.querySelector('[data-news-engine-source-state]');if(source)source.textContent='منابع: مرکز سنجش، شورای عالی و آموزش از راه دور'};

})();