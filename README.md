# mhtheme

ثيم كامل لـ ERPNext 15 و16. متصمم للعربي الأول، وشغال بالإنجليزي كمان.

## الفكرة

الشاشة هادية: أبيض وحبر، واللون بيظهر في مكان واحد بس، اللي محتاج حد يتحرك.

كل مستند لسه مستني بيظهر كشريط. **سُمك الشريط هو المبلغ**، ومكان وقوفه هو المحطة اللي مستني عندها. **الفضي ماشي في معاده، والملون متأخر.** والزرار اللي جنب العنوان بيفتح الخطوة الجاية.

| الشاشة | بتعمل إيه |
|---|---|
| **البيع، الشراء، المخزن، الناس، الفلوس** | حركة كل قسم من بيانات النظام نفسها. اختار شريط، والزرار بيفتح الخطوة الجاية. |
| **خط الأيام** | دوس على اسم أي محطة تشوف كل مستنداتها على الأيام، وتحدد المتأخر كله مرة واحدة. |
| **يومي** | مواعيدك بالساعة، ومهامك، وطلباتك من إجازات ومصروفات. |
| **كل حاجة** | بحث واحد عن أي شاشة أو تقرير أو عميل أو مستند، وتحته كل الشاشات. |
| **جوه المستند** | مسار المستند، وكل صنف وصل لفين. |
| **رابط العميل** | من قايمة أمر البيع: رابط يتابع منه العميل طلبه من غير حساب. |
| **في القوايم** | مستندات القسم فوق القايمة، ونظرة سريعة بحرف Q. |

الثيم مش بيعدّل ملفات ERPNext، ومش بيسجل مستندات. أزرار الخطوة الجاية بتفتح مسودة ERPNext نفسها، ومفيش حاجة بتتسجل غير لما تحفظ. وكل مستخدم بيشوف اللي صلاحياته تسمح بيه بس.

شاشة "الناس" محتاجة تطبيق الموارد البشرية (Frappe HR). من غيره بتظهر الشاشات بس.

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

- **لمستخدم واحد:** زرار "ارجع لشكل ERPNext الأصلي" تحت في "كل حاجة"، أو من نافذة تبديل المظهر.
- **للموقع كله:** شيل علامة "تفعيل الثيم" من إعدادات mhtheme.
- **للحذف:** `bench --site SITE uninstall-app mhtheme`، أو من صفحة الموقع على Frappe Cloud.

## For developers

- `mhtheme/flow.py` holds the areas, their stations, what waits at each, and the next step.
- `mhtheme/order_page.py` and `mhtheme/www/order-status.html` are the customer's page and its link.
- `mhtheme/palette.py` and `mhtheme/theme.py` build the colours of buttons and backgrounds from Mhtheme Settings.
- `mhtheme/public/js/threads.js` and `satin.js` draw the ribbons, and `mhtheme/public/js/home/` has the views of the home page.
- Every phrase has the translation context `Mhtheme`, so the theme never changes a word of ERPNext.
- Tests: `bench --site SITE run-tests --app mhtheme`

Font: Alexandria, under the SIL Open Font License, included in `mhtheme/public/fonts`.
