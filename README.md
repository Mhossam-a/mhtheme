# mhtheme

إعادة تصميم ERPNext 16، موديول موديول. عربي وإنجليزي.

**الموديولات الجاهزة:** المشتريات. باقي الأقسام بتفتح صفحات ERPNext الأصلية بشكل الثيم، لحد ما دورها ييجي.

## المشتريات

كل عملية شراء سطر واحد من ست خطوات: الطلب، عرض السعر، أمر الشراء، الاستلام، الفاتورة، الدفع. الزرار اللي على السطر هو الخطوة الجاية.

| الشاشة | بتعمل إيه |
|---|---|
| **الصفحة الرئيسية** | كل المشتريات المفتوحة، والمتأخر فوق، ومواعيد وصول البضاعة، والأسعار اللي اتغيرت. |
| **الفورم** | المطلوب بس قدامك، والباقي ورا زرار واحد. وعلى الجنب الإجمالي واللي ناقص والخطوة الجاية. |
| **الاستلام** | بيبدأ من أمر الشراء، وجنب كل كمية المطلوب واللي وصل قبل كده. |
| **مقارنة العروض** | الموردين جنب بعض، والأرخص متحدد، وممكن تقسم الأصناف على أكتر من مورد. |
| **التقارير** | كل تقرير باسم السؤال اللي بيجاوب عليه. |

الثيم مش بيعدّل ملفات ERPNext. الأزرار بتفتح مسودات ERPNext نفسها، فكل القواعد ودورات الاعتماد شغالة زي ما هي. وكل مستخدم بيشوف اللي صلاحياته تسمح بيه بس.

## التركيب على Frappe Cloud

1. من Frappe Cloud: افتح الـ Bench Group، وبعدها **Apps**، ثم **Add App**، ثم **Add from GitHub**، واختار `Mhossam-a/mhtheme` والفرع `main`.
2. اعمل **Deploy** للـ Bench Group.
3. افتح الموقع التجريبي، ومن **Apps** ركّب **mhtheme**.

جرّبه الأول على موقع تجريبي، وخد نسخة احتياطية قبل ما تركّبه على موقعك الأصلي.

## التركيب على سيرفرك

```bash
cd ~/frappe-bench
bench get-app https://github.com/Mhossam-a/mhtheme
bench --site SITE install-app mhtheme
bench build --app mhtheme
bench restart
```

## الرجوع لشكل ERPNext الأصلي

- **لمستخدم واحد:** من نافذة تبديل المظهر (Switch Theme): "ارجع لشكل ERPNext الأصلي".
- **للموقع كله:** شيل علامة "تفعيل الثيم" من إعدادات mhtheme.
- **للحذف:** `bench --site SITE uninstall-app mhtheme`، أو من صفحة الموقع على Frappe Cloud.

## For developers

- `mhtheme/buying.py` reads purchases as lines of six steps. `mhtheme/public/js/buying/` has its pages and forms.
- `mhtheme/public/js/modules.js` decides which module a page belongs to and how each module opens.
- `mhtheme/order_page.py` and `mhtheme/www/order-status.html` are the customer's page and its link.
- `mhtheme/palette.py` and `mhtheme/theme.py` build the colours of buttons and backgrounds from Mhtheme Settings.
- Every phrase has the translation context `Mhtheme`, so the theme never changes a word of ERPNext.
- Tests: `bench --site SITE run-tests --app mhtheme`

Font: Rubik, under the SIL Open Font License, included in `mhtheme/public/fonts`.
