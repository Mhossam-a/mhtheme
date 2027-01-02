# mhtheme

إعادة تصميم ERPNext 16، موديول موديول. عربي وإنجليزي.

**الموديولات الجاهزة:** المشتريات، والمبيعات، والمخازن، والحسابات، والموارد البشرية والمرتبات، والتصنيع، والمشاريع، والأصول، والدعم، والجودة. أي قسم تاني بيفتح صفحات ERPNext الأصلية بشكل الثيم.

## الصفحة الأولى: اليوم

بعد الدخول، كل مستخدم بيشوف شغله هو من كل الأقسام اللي صلاحياته تسمح بيها.

| الجزء | بيعمل إيه |
|---|---|
| **المستني منك** | قايمة واحدة مرتبة: المتأخر، وبعده اللي بانتظار قرارك، وبعده المستحق خلال أسبوع، وبعده اللي من غير تاريخ. كل سطر عليه المبلغ أو الأيام، وزرار الخطوة اللي بعده. الأزرار اللي فوق القايمة بتعرض شغل قسم واحد. |
| **التفاصيل جنب القايمة** | لما تختار سطر، المستند بيظهر جنبه وتاخد القرار من غير ما تسيب الصفحة. الموافقة والرفض بيظهروا للطلبات اللي ERPNext نفسه سامحلك بيها، والمستند اللي عليه workflow بيتفتح علشان خطواته تمشي زي ما هي. على الشاشات الصغيرة السطر بيفتح المستند. |
| **التطبيقات** | كل تطبيق متسطب على الموقع ليك صلاحية عليه. |
| **إنشاء جديد، وآخر ما فتحته** | أكتر المستندات استخدامًا، وآخر 6 مستندات فتحتهم على نفس المتصفح. |
| **كل الأقسام** | كل قسم وقوايمه، وعلامة + للإنشاء على طول. |

## التطبيقات

زرار **سطح المكتب** تحت التطبيقات على طول، ومعاه زرار تاني في صفحة اليوم: بيفتح سطح المكتب.

زرار **التطبيقات** أول حاجة في الشريط الجانبي، من أي صفحة. بيعرض كل التطبيقات وأقسام كل تطبيق، وفوقهم بحث: اكتب أول حروف القسم واضغط Enter. عنوان سطح المكتب الأصلي `/desk/desktop`.

### سطح المكتب

- أيقونة لكل قسم من صلاحياتك واسمه تحتها. ضغطة واحدة تفتح القسم. الرسومات هي رسومات ERPNext نفسها، ملونة على مربع فاتح، بلون لكل تطبيق. الأقسام اللي بتدير النظام ورا أيقونة "كل الأقسام"، واختيارك بيفضل محفوظ على نفس المتصفح.
- تحت اسم القسم عدد الشغل المستني منك فيه، أو المتأخر بالأحمر.
- تحت الأيقونات **الأسبوعين الجايين**: الرصيد في الخزينة والبنك، واللي هيدخل واللي هيتصرف كل يوم، ورصيد نهاية اليوم. لشركتك الحالية بس، ولمن له صلاحية على الحسابات. اضغط على أي يوم تشوف مستحقاته.
- لو الرصيد مش هيغطي المدفوعات، بيقترح إزاي تغطي النقص: عميل يسدد المتأخر، أو سداد يتأجل. ده تجربة على الشاشة بس، ومفيش مستند بيتغير.
- اللي شغله في المخازن ومالوش صلاحية على الحسابات بيشوف مكانها الشحنات الواردة والصادرة كل يوم.
- جنبها **المطلوب اليوم** والمتأخر، وزرار الخطوة الجاية جنب كل سطر.
- اكتب أول حروف القسم من أي مكان في الصفحة واضغط Enter. لو مش قسم، نفس الخانة بتبحث في النظام كله. والأسهم بتتنقل بين الأقسام.
- آخر المستندات اللي فتحتها على نفس المتصفح.
- لو موقعك على وضع "Desktop Icons" ورتبت الأيقونات بنفسك، ترتيبك بيفضل زي ما هو، والأيقونات بس بتاخد رسومات الثيم. كليك يمين ثم Edit Layout لسه شغالة.

## المشتريات

كل عملية شراء سطر واحد من ست خطوات: الطلب، عرض السعر، أمر الشراء، الاستلام، الفاتورة، الدفع. الزرار اللي على السطر هو الخطوة الجاية.

| الشاشة | بتعمل إيه |
|---|---|
| **الصفحة الرئيسية** | كل المشتريات المفتوحة، والمتأخر فوق، ومواعيد وصول البضاعة، والأسعار اللي اتغيرت. |
| **الفورم** | المطلوب بس قدامك، والباقي ورا زرار واحد. وعلى الجنب الإجمالي واللي ناقص والخطوة الجاية. |
| **الاستلام** | بيبدأ من أمر الشراء، وجنب كل كمية المطلوب واللي وصل قبل كده. |
| **مقارنة العروض** | الموردين جنب بعض، والأرخص متحدد، وممكن تقسم الأصناف على أكتر من مورد. |
| **التقارير** | كل تقرير باسم السؤال اللي بيجاوب عليه. |

## المبيعات

كل عملية بيع سطر واحد من خمس خطوات: عرض السعر، أمر البيع، التسليم، الفاتورة، التحصيل.

| الشاشة | بتعمل إيه |
|---|---|
| **الصفحة الرئيسية** | كل المبيعات المفتوحة، والمتأخر فوق، ومواعيد خروج البضاعة، والعملاء المتأخرين في الدفع. |
| **الفورم** | جنب كل صنف الموجود منه في المخزن وآخر سعر للعميل ده، من الفواتير والأوامر. اضغط عليه، أو F9 وأنت في السطر، تشوف الأسعار اللي قبله ورصيد كل مخزن. وعلى الجنب اللي على العميل والمتبقي من حد الائتمان. |
| **التسليم** | بيبدأ من أمر البيع. ولو البضاعة مش موجودة، الخطوة الجاية بتبقى طلبها. |
| **التحصيل** | شاشة الدفع بالمطلوب بس: مين، كام، وفين. |
| **التقارير** | كل تقرير باسم السؤال اللي بيجاوب عليه. |

## المخازن

| الشاشة | بتعمل إيه |
|---|---|
| **الصفحة الرئيسية** | تلات قوايم: الداخل، والخارج، والمنقول بين المخازن، والمتأخر فوق. وتحتهم كل صنف وكميته في كل مخزن، واللي قرب يخلص الأول. |
| **النقل** | اضغط على أي كمية وانقلها أو صحّحها أو شوف حركاتها. والموجود في المخزن مكتوب جنب كل صنف. |
| **الجرد** | اكتب اللي عدّيته والفرق بيظهر في وقته. اللي كتبته بيفضل محفوظ على الجهاز، ومفيش كمية بتتغير غير لما تأكد. |
| **التقارير** | كل تقرير باسم السؤال اللي بيجاوب عليه. |

## الحسابات

| الشاشة | بتعمل إيه |
|---|---|
| **الصفحة الرئيسية** | بتجاوب على سؤال واحد: الفلوس تكفي الأربع أسابيع الجاية ولا لأ. وتحتها مين عليه لنا، وعلينا لمين، والمتأخر فوق، والمسودات اللي لسه ماخلصتش. |
| **سجّل حركة مالية** | بتختار اللي حصل: عميل دفع، دفعنا لمورد، مصروف، أو تحويل بين حساباتنا. والقيد بطرفيه بيطلع جاهز للمراجعة. |
| **الدفع والتحصيل** | كل فواتير العميل أو المورد قدامك، تختار منها وتتدفع في حركة واحدة. |
| **رسوم التحويل** | لو على السند رسوم أو ضرايب أو خصومات، بتظهر في ملخصه على الجنب، ومعاها الفرق المطلوب تسويته بالأحمر. عرض بس: الحساب والحسابات زي ما ERPNext بيعملها. |
| **القيد اليومي** | جنب كل حساب رصيده، وهل القيد هيزوّده ولا ينقّصه، والفرق بين المدين والدائن بيظهر في وقته. |
| **التقارير** | كل تقرير باسم السؤال اللي بيجاوب عليه. |

## الموارد البشرية والمرتبات

محتاجة تطبيق **Frappe HR** متركّب على الموقع. من غيره الجزء ده ما بيظهرش، وباقي الثيم شغال عادي.

| الشاشة | بتعمل إيه |
|---|---|
| **الموظفون** | الطلبات اللي مستنية ردك، وبتوافق أو ترفض من مكانك وقدامك رصيد الموظف ومين غايب في نفس الوقت. وتحتها الأسبوعين الجايين لكل الناس. |
| **الإجازات** | الموظفين تحت بعض والأيام بالعرض، وكل إجازة شريط بطول مدتها. دوسة على يوم فاضي تفتح طلب إجازة جاهز. |
| **الحضور** | الشهر كله في جدول واحد، وتسجيل اليوم بدوسة، وزرار يسجّل الباقين حاضرين. |
| **المصروفات** | كل مطالبة أو سلفة سطر من تلات خطوات: الطلب، الرد، الدفع. |
| **المرتبات** | الشهر وصل لفين: إعداد القسائم، تأكيدها، دفعها. وإيه اللي ناقص قبل ما تبدأ، زي موظف مالوش مرتب. |
| **صفحتي** | لكل موظف: رصيد إجازاته وطلباته وقسائم مرتبه، وتسجيل الوصول والخروج لو الشركة مفعّلاه. |

## التصنيع

| الشاشة | بتعمل إيه |
|---|---|
| **الصفحة الرئيسية** | كل أمر عمل سطر من أربع خطوات: الأمر، المواد، العمليات، الناتج. وتحتها المواد الناقصة لكل الأوامر مع بعض بزرار يطلبها، واللي العملاء طلبوه ولسه ما اتصنعش. |
| **المواد** | المخزون بيتوزع على الأوامر حسب ميعاد البدء، فمفيش أمرين يتقال لهم إن نفس الكمية بتاعتهم. |
| **الورشة** | كل محطة وشغلها الحالي واللي بعده. العامل يبدأ ويوقف وينهي من نفس الشاشة، وهي مناسبة للتابلت. |
| **التقارير** | كل تقرير باسم السؤال اللي بيجاوب عليه. |

## المشاريع

| الشاشة | بتعمل إيه |
|---|---|
| **الصفحة الرئيسية** | كل المشاريع على خط زمني واحد. الجزء الممتلئ هو اللي خلص، وخط اليوم بيوريك المفروض توصل فين. وتحتها مهامك، والمتأخر عند غيرك، والمهام اللي مالهاش مسؤول. |
| **صفحة المشروع** | المهام على نفس الخط الزمني، تتعلّم كمنتهية بدوسة، ومهمة جديدة بكتابة اسمها. وقدامك الساعات والتكلفة. |
| **ساعاتي** | الأسبوع كله في جدول واحد. شغل الأسبوع اللي فات بيبقى جاهز، تكتب الساعات بس. |
| **التقارير** | كل تقرير باسم السؤال اللي بيجاوب عليه. |

## الأصول

| الشاشة | بتعمل إيه |
|---|---|
| **الصفحة الرئيسية** | المعطّل وبقاله كام يوم، والصيانة اللي معادها قرّب، والتأمين اللي هيخلص. وتحتها كل أصل فين ومع مين، تقسمها حسب المكان أو الشخص أو النوع. |
| **الضغط على أي أصل** | تنقله أو تسلّمه لموظف، أو تبلّغ عن عطل، أو تجدول صيانته. |
| **الصيانة** | زرار واحد إن الصيانة خلصت، وERPNext بيحدد معاد اللي بعدها. الفني بيشوف شغله حتى لو مالوش صلاحية على الأصول نفسها. |

## الدعم

| الشاشة | بتعمل إيه |
|---|---|
| **الصفحة الرئيسية** | العملاء اللي مستنيين ردك، والأطول انتظار الأول، وجنبهم المحادثة كاملة. ترد، أو تاخد البلاغ عليك، أو تقفله من نفس المكان. |
| **تحتها** | مطالبات الضمان، والزيارات اللي معادها قرّب. |

ERPNext بيخفي قسم الدعم من الشريط الجانبي. الثيم بيظهره، إلا لو رتّبت الشريط بنفسك.

## الجودة

| الشاشة | بتعمل إيه |
|---|---|
| **الصفحة الرئيسية** | البضاعة اللي مستنية فحص، داخلة أو خارجة. زرار الفحص بيفتح النموذج وفيه بنود الصنف والحدود المقبولة. |
| **تحتها** | اللي ما نجحش وليه، والمشاكل المفتوحة، واللي اتفقتوا عليه، وأكتر أصناف بتفشل. |
| **الموظف** | يبلّغ عن مشكلة ويتابع اللي بلّغ عنه بس. |

## التابات والحركة

كل صفحة تفتحها (قائمة، مستند، تقرير، أو صفحة قسم) بتفضل في تاب فوق، ولما ترجع لها بتلاقيها زي ما سبتها: نفس الفلاتر، ونفس المكان في القائمة، والكلام اللي كتبته ولسه محفظتوش.

- **نقطة على التاب** معناها إن فيه تغيير لسه متحفظش. لو قفلت التاب، الثيم بيسألك: تحفظ، ولا تقفل من غير حفظ.
- **قفل:** علامة × أو زرار الماوس اللي في النص. **ترتيب:** اسحب التاب. **تنقل بالكيبورد:** ‏Alt + Page Up / Page Down.
- **كليك يمين** على التاب: تثبيت، وفتح في نافذة جديدة، وإغلاق الباقي أو الكل. اللي متحفظش بيفضل مفتوح.
- أسماء التابات بتبان من غير ما تتزنق. لو المفتوح أكتر من مساحة الشريط، بيفضل قدامك آخر اللي استخدمته، والباقي في زرار «أخرى» في الآخر.
- الزرار ده بيعرض كل المفتوح، وفيه بحث، وتقدر تقفل منه أي صفحة. أكتر حاجة 15 تاب، وبعدها أقدم تاب متحفظ بيتقفل لوحده.
- التابات بترجع بعد ما تعمل تحديث للصفحة، لكن المستند الجديد اللي متحفظش بيضيع مع التحديث، والمتصفح بيحذرك قبلها. على الموبايل مفيش تابات.

القوائم والمستندات بتتحرك حركة بسيطة لما تتفتح. ولما تغيّر الفلتر أو الترتيب، الصفوف اللي فضلت بتتزحلق لمكانها الجديد والجديدة بس هي اللي بتظهر. التابات والحركة يتقفلوا للموقع كله من إعدادات mhtheme، أو لكل مستخدم من نافذة تبديل المظهر. واللي جهازه متظبط على تقليل الحركة مش هيشوفها.

## شروط ERPNext والاعتماد

الثيم بيعرض ERPNext ويضغط زرايره هو، ومفيهوش أي طريق يعدّي شروطه:

- **القيد غير المتوازن** ينفع يتحفظ مسودة زي ERPNext، لكن مينفعش يتعتمد. بطاقة القيد بتقول الفرق كام.
- **فاتورة المبيعات مع تحديث المخزون** بتخصم الكمية وقت الاعتماد من غير سند تسليم، ولو الكمية مش كفاية ERPNext بيرفضها.
- **الـ Workflow:** بطاقة المستند بتقول الحالة الحالية وفيها خطوة الاعتماد اللي من حقك، وهي نفس اللي في قائمة الإجراءات. الزراير السريعة في صفحات الثيم (تأكيد ساعات الأسبوع، أمر الشغل، صيانة الأصل، الطلبات) بتقف لو المستند له دورة اعتماد.

## المراجعة قبل الاعتماد

لما تضغط اعتماد، رسالة التأكيد بتعرض الطرف والإجمالي، ومعاهم أي حاجة غير معتادة تستاهل نظرة:

- رقم فاتورة المورد مسجل قبل كده، أو مستند بنفس الطرف والمبلغ من كام يوم.
- سعر صنف مختلف كتير عن آخر مرة، أو سطر من غير سعر، أو صنف متكرر.
- كمية أكبر من الموجود في المخزن.
- مستند من غير ضريبة والمعتاد إن عليه ضريبة، أو تاريخ بعيد.
- عميل عليه فواتير متأخرة، أو دفعة مش مربوطة بفاتورة، أو مصروف من غير إيصال.

دي تنبيهات بس: تقدر تعتمد في كل الأحوال، وشروط ERPNext ومسار الموافقات زي ما هي. **عرض في المستند** بيوديك للسطر من غير ما يعتمد حاجة. الإيقاف ونسبة فرق السعر من إعدادات الثيم.

## ألوان الحالات

اللون للي لسه محتاج شغل، واللي خلص هادي. كل حالة ليها علامة واحدة في كل القوائم والمستندات والعرض السريع:

| الحالة | اللون | العلامة |
|---|---|---|
| مسودة | أبيض بإطار | دايرة منقطة |
| معتمد، مكتمل، مدفوع | رمادي مزرق هادي | صح |
| تحت التنفيذ، ومهمة أو مشروع مفتوح | أزرق | دايرة ونقطة |
| بانتظار حاجة (دفع، تسليم، موافقة) | برتقالي | ساعة |
| مكتمل جزئيًا | أزرق | نص دايرة |
| متأخر أو مرفوض | أحمر | علامة تعجب |
| ملغي | رمادي، والمبلغ مشطوب | إكس |
| مغلق أو منتهي | رمادي | شرطة |

مراحل الـ Workflow بتاخد نفس الألوان: أول مرحلة مسودة، والمرحلة اللي بتعتمد المستند هادية بعلامة صح، والرفض أحمر، واللي بينهم برتقالي. والمراحل اللي في النص بتمشي على الـ Style لو اخترته ليها في ERPNext.

في قائمة القيود، الحالة بتقول معتمد أو مسودة أو ملغي، ونوع القيد مكتوب تحت العنوان لو مش قيد عادي. والعرض السريع للقيد فيه المدين والدائن والإجمالي، ولو فيه فرق بيظهر.

## التاريخ ومركز التكلفة والمشروع والفرع

- الحقول دي بتظهر دايمًا فوق في أول المستند، جنب العميل أو المورد، حتى لو ERPNext حاططها في قسم مقفول أو تاب تاني. هي نفس حقول ERPNext، اللي اتغير مكانها على الشاشة بس.
- أي بُعد محاسبي تضيفه من ERPNext (Accounting Dimension) زي الفرع بيظهر لوحده.
- في القيد اليومي الحقول دي مكانها السطور، فمركز التكلفة عمود في الجدول، والمشروع والفرع بيظهروا على الشاشة العريضة أو لما يتكتب فيهم. اللي اختار أعمدته بنفسه بتفضل زي ما هي.
- تقدر تقفلها من إعدادات الثيم.

## فاتورة المورد جنب الفورم

في فاتورة المشتريات زرار **فاتورة المورد**: بيفتح صورة الفاتورة أو الـ PDF جنب الحقول، فتقراها وتسجلها من نفس الشاشة. نفس الزرار باسم **المستند الأصلي** في سند الاستلام وعرض سعر المورد وطلب المصروفات وسند القبض والصرف والقيد اليومي وأمر البيع وصيانة الأصل، وفي أي مستند تاني من أقسام الثيم عليه صورة أو PDF.

- ضيف الملف بالسحب أو اللصق أو الاختيار، حتى قبل ما تحفظ المستند. بيترفق لوحده مع أول حفظ، ولو الرفع فشل بيقولك السبب وتقدر تعيد المحاولة. الملف اللي لسه مش محفوظ بيضيع لو قفلت الصفحة، زي باقي بيانات المستند الجديد.
- الصورة بتتكبر (الأزرار أو `Ctrl` مع عجلة الماوس أو ضغطتين)، وتتلف، وتتحرك بالماوس. وعرض اللوحة بيتغير من حافتها.
- إجمالي المستند مكتوب تحت الورقة، تقارنه بإجمالي الفاتورة.
- لو سبت اللوحة مفتوحة، بتفتح لوحدها مع المستند اللي بعده من نفس النوع.
- على الموبايل بتظهر فوق الحقول، والزرار بيسمح بتصوير الفاتورة على طول.
- الثيم مش بيقرا الصورة ولا بيملا الحقول منها. الرفع والصلاحيات بتوع ERPNext زي ما هم، والملف بيبقى خاص (Private).

## صفحة تسجيل الدخول

- جنب خانات الدخول لوحة من رسومات أقسام موقعك بدرجات لون الأزرار، أو بلون كل قسم لو اخترت كده من الإعدادات.
- العنوان والسطر اللي تحته واللوجو من إعدادات الثيم.

## القوائم

فوق كل قائمة ليها حالات، الحالات نفسها وعدد المستندات في كل واحدة: الكل، متأخر، مسودة، غير مدفوع. ضغطة واحدة تعرض اللي في الحالة دي بس.

## القائمة الجانبية

السهم جنب اسم القسم فوق القائمة بيقفلها، ولما تتقفل بتلاقيه أول حاجة في شريط التابات ويفتحها تاني. ينفع كمان `Ctrl+/`. الثيم بيفتكر اختيارك.

مجموعة واحدة بس مفتوحة في الوقت الواحد: بتاعة الصفحة اللي إنت فيها، أو آخر واحدة فتحتها.

## عناوين الحقول والجداول

- اسم كل حقل بخط أخف، وقيمته تحته أتقل وأغمق، فالعين بتروح للبيانات الأول، ومقاس واحد في كل المستندات والنوافذ والفلاتر.
- عناوين أعمدة الجدول تقيلة وواضحة، ولو العمود ضيق العنوان بينزل سطر تاني بدل ما يتقطع. الأرقام تحت عناوينها.
- الجدول اللي اسمه زي اسم القسم مبيتكررش اسمه مرتين.
- عنوان العمود الطويل بياخد سطرين بالكتير طول ما فيه مكان، والجدول الفاضي أعمدته متوازنة.
- مفيش حقل بيقف لوحده في آخر صف من أول المستند، وخانة الباركود سطر واحد فوق جدولها.
- في الحركة المخزنية أعمدة المخازن بتتغير أول ما تختار نوع الحركة.
- عرض كل عمود بيتحسب من اللي مكتوب فيه، فالأرقام والتواريخ بتبان كاملة والاسم بياخد الباقي. لو الشاشة مش مكفية الجدول بيتحرك بالعرض. العمود اللي سحبته بإيدك بيفضل زي ما سبته.

## إدخال البيانات بالكيبورد

- **Enter** بينقلك للحقل اللي بعده، و**Shift + Enter** بيرجعك. جوه الجدول بيمشي خلية خلية، وفي آخر السطر بيضيف سطر جديد. سيب السطر الأخير فاضي واضغط Enter، بيخرج من الجدول والسطر الفاضي بيتشال.
- **F8** بينسخ القيمة من السطر اللي فوق.
- زرار **تكبير الجدول** بيدي الجدول الصفحة كلها، وبيرجع بنفس الزرار.
- الخانة البيضا بخط حواليها للكتابة، والخانة المظللة من غير خط النظام بيملاها.
- القسم المقفول بيعرض أهم 3 قيم جواه من غير ما تفتحه.
- بطاقة المستند بتعد البيانات المطلوبة الناقصة، وكل واحدة بتوديك لمكانها.

## القوائم

- الاسم بيبان كامل، ولو طويل بينزل سطر تاني. باقي الأعمدة بتاخد قد اللي فيها.
- العمود اللي كل قيمه زي الاسم بالظبط مبيظهرش، لأنه تكرار.
- زرار العين (العرض السريع) له مكان لوحده في آخر السطر، ومبيغطيش على علامة التحديد.
- اسحب حرف العمود من فوق علشان تغير عرضه، وERPNext بيحفظه.

## تغيير الشركة في المستند

لو غيّرت الشركة في مستند لسه مسودة، ERPNext بيسيب عليه حسابات ومخازن ومراكز تكلفة الشركة القديمة، وبيرفضها بعدين وقت الاعتماد. الثيم بيشيلها في ساعتها:

- كل حساب أو مخزن أو مركز تكلفة أو قالب ضريبة بيتبدل باللي يقابله في الشركة الجديدة (نفس الدور في إعدادات الشركة، أو نفس الاسم).
- اللي ملوش مقابل، زي المشروع، بيتفضى.
- فوق المستند بيظهر بيان بكل قيمة اتغيرت وكانت إيه، ولو العملة اتغيرت بينبهك إن الأسعار متحولتش.
- الحفظ بيستنى لحد ما ده يخلص. المستند المعتمد مبيتلمسش، وشروط ERPNext زي ما هي.

## المظهر: من فوق في أي صفحة

زرار **المظهر** في الشريط اللي فوق. كل مستخدم بيختار منه لنفسه، والتغيير بيظهر على طول من غير حفظ:

- فاتح، أو داكن، أو حسب الجهاز.
- اللون: أزرق، أو سماوي، أو رمادي، أو رملي.
- الخط: IBM Plex Sans Arabic، أو Cairo، أو Tajawal، أو Readex Pro، وكل واحد مكتوب بشكله.
- المسافات، والرجوع لشكل ERPNext الأصلي.

على الموبايل الزرار في سطح المكتب. ونفس الاختيارات موجودة في نافذة تبديل المظهر (Switch Theme).

## إعدادات الثيم

من **إعدادات mhtheme** (أو من زرار المظهر، ثم "إعدادات الموقع كله") لمدير النظام:

- **اللون والخط** للموقع كله وصفحة الدخول، بعينة من كل واحد. اللي اختار لنفسه من زرار المظهر بيفضل على اختياره. ولو عندك لون لشركتك، اكتبه في "لون شركتك" والثيم بيظبطه عشان الكتابة عليه تفضل واضحة.
- **المراجعة قبل الاعتماد:** تشغيل أو إيقاف، ونسبة فرق السعر اللي بعدها يظهر التنبيه (الأصل 20%).
- **ألوان الأيقونات:** لون هادئ واحد (الأصل)، أو لون مستقل لكل قسم: اضغط على القسم واختار لونه. اللون الفاتح قوي بيتغمّق لوحده عشان الكتابة عليه تفضل واضحة.
- **حقول تظهر دائمًا:** الحقول اللي تفضل ظاهرة في كل مستند حتى لو فاضية. الملاحظات ظاهرة من الأول في القيد اليومي وفاتورة المبيعات وفاتورة المشتريات والحركة المخزنية وطلب المصروفات، حتى لو ERPNext حاططها في تاب تاني.
- **فتح المستندات:** على الحقول الأساسية أو على كل الحقول، والمسافات، والنظرة السريعة.
- **الصفحة الأولى بعد تسجيل الدخول**، وصفحة الدخول.

في القيد اليومي، ERPNext بيكتب الملاحظة لوحده إلا لو "Custom Remark" متعلّم عليها. لما تكتب ملاحظة، الثيم بيعلّم عليها عشان كلامك ميتغيرش.

## التقارير

كل تقارير ERPNext بتشتغل زي ما هي، والحساب كله من ERPNext. الثيم بيغيّر طريقة العرض بس:

- **الفلاتر:** كل فلتر عليه اسمه، والمهم بس ظاهر، والباقي تحت "المزيد من الفلاتر". وفيه اختيار سريع للفترة: هذا الشهر، الشهر الماضي، هذا الربع، هذا العام.
- **الأرقام المهمة فوق:** ملخص التقرير أو إجمالياته، وجنبها الرسم.
- **الجدول:** كل عمود على قد اللي فيه، والأعمدة الفارغة أو المكررة مخفية وبترجع بضغطة، والعملة مكتوبة مرة واحدة فوق العمود، والصفر شرطة.
- **الموبايل:** قايمة بدل الجدول، والضغط على أي صف بيفتح كل تفاصيله. الجدول موجود برضو.

ملف Excel والطباعة بيطلعوا بكل الأعمدة زي ERPNext.

## الحاجات اللي بتتحرك بالعرض

التبويبات واللوحات والجداول والتقويم كلها بقت بنفس الطريقة: الطرف بيبهت لو فيه باقي، وسهم على كل ناحية للماوس، وأسهم الكيبورد شغالة، وعلى الموبايل بالسحب.

## المرتجعات

من فاتورة أو سند تسليم أو سند استلام معتمد: زرار "تسجيل مرتجع" أو "إنشاء إشعار دائن/مدين". الفورم بيقول هيحصل إيه للمخزون وللمستحق، والمسودات بتظهر في صفحة المخازن أو الحسابات.

## الألوان

كل المساحات فاتحة وهادية، ومفيش خلفيات غامقة إلا لو اخترت الوضع الداكن. اللي واقف عليه (التاب، أو القسم، أو الخطوة) خلفيته فاتحة بلون الثيم. والكلام ده بالأزرق، اللون الأصلي، ولو اخترت لون تاني بياخد مكانه:

- **الأزرق القوي** للخطوة اللي بعدها بس: الزرار الأساسي، والشغل اللي ماشي.
- **الأحمر** للمتأخر والمرفوض بس، و**البرتقالي** للي مستني حد.
- **كل حاجة تانية** (الأيقونات، والخطوات اللي خلصت، وحروف الأسماء) درجات هادية من نفس العائلة، والصفحات بيضا.
- لو عايز لون مستقل لكل قسم في الأيقونات: إعدادات الثيم، ثم أيقونات الأقسام. الموقع اللي كان مختار ألوان بنفسه بيفضل عليها.
- أي جزء بيضيفه تطبيق تاني فوق الصفحة (زي اختيار الشركة) بياخد خلفية الصفحة، ولون الشركة بيفضل علامة عليه.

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

## المصطلحات العربية

ترجمة ERPNext نفسها فيها أسماء غلط أو ناقصة. الثيم بيصلّحها على الشاشة، زي "سند استلام" و"أمر شراء" و"مسير رواتب". لو عايز اسم مختلف، ضيفه في قايمة Translation في ERPNext، واللي هتكتبه هو اللي هيظهر. أسماء الأعمدة في التقارير بتتصلّح على الشاشة برضو، أما الطباعة وملف Excel فبترجمة ERPNext زي ما هي.

## الرجوع لشكل ERPNext الأصلي

- **لمستخدم واحد:** من زرار المظهر أو نافذة تبديل المظهر (Switch Theme): "الرجوع إلى مظهر ERPNext الأصلي". وترجع للثيم من نافذة تبديل المظهر.
- **للموقع كله:** شيل علامة "تفعيل الثيم" من إعدادات mhtheme.
- **للحذف:** `bench --site SITE uninstall-app mhtheme`، أو من صفحة الموقع على Frappe Cloud.

## For developers

- `mhtheme/buying.py`, `mhtheme/selling.py`, `mhtheme/assets.py` and the like read one module each, with the pieces in `mhtheme/lines.py`.
- `mhtheme/public/js/flow/` draws the pages and forms of every module. The folders next to it (`buying/`, `assets/` and so on) describe one module each.
- `mhtheme/public/js/today/` is the first page. `waits.js` turns the board of each module into rows, and `mhtheme/today.py` reads assignments and approvals.
- `mhtheme/public/js/today/pane.js` draws what stands beside that list, through `read_document()` and `draw_document()` of `quick_look.js` and the request functions of `people/request.js`. `_facts()` in `today.py` reads amounts with the permissions of the user.
- `mhtheme/public/js/apps.js` is the apps button of the rail and what it opens. It asks the sidebar of ERPNext for the apps and sections, so permissions are ERPNext's.
- `mhtheme/public/js/guests.js` finds what other apps put in the bar of a page or as a band over it, by its tinted ground, and `css/_guests.scss` calms it. It changes looks only, never what the part does.
- `mhtheme/public/css/_buttons.scss` holds the three kinds of button (filled, white with an edge, red) for both of Frappe's button families, with their hover, pressed and disabled looks. Change a button there and nowhere else.
- `mhtheme/public/js/list_ways.js` puts the states of a list over it with their counts. The counts are those of ERPNext (`get_group_by_count`), and a press sets its own status filter.
- `mhtheme/public/js/desktop/` draws ERPNext's desktop: `index.js` the icons and search, `plan.js` the two weeks ahead and the work of the day (from `soon` in `accounts.board()` and the lanes of `stock.board()`; what is tried there stays in the browser), `walk.js` the arrow keys, `grow.js` the opening movement, `pictures.js` puts the icons of ERPNext (`desktop_icons/solid`) on tiles in our colours, `drawings.js` holds the drawings for what has none (Phosphor Icons, MIT licence, in the file itself). ERPNext's own grid stays under it for "Edit Layout". What waits is read by `today/work.js`, which the page of the day shares.
- `mhtheme/check.py` finds what is unusual in a draft, for the question before a submit. It only reads, with the permissions of the user and inside the company of the document, and a part that fails says nothing. `mhtheme/public/js/submit_look.js` puts the notes in ERPNext's own confirm dialog, and before a workflow action. It never submits, refuses or answers for the person.
- `mhtheme/public/js/money.js` draws the currency symbol in fields being edited (as a picture beside the number, never in the value) and drops "(SAR)" from labels while the whole document is in the currency of the company.
- `mhtheme/prices.py` and `mhtheme/public/js/flow/past.js` tell the last prices of an item and where it is. They only read, with the permissions of the user and for the company of the document.
- `mhtheme/public/js/home_head.js` puts the page bar in line with the first line of Today and the homes, only when both fit. Other apps add buttons to that bar, so test with some there.
- `mhtheme/public/js/flow/entry.js` is the keyboard (Enter, F8), the enlarged table and the summary of a closed section. It never saves or submits.
- `mhtheme/public/js/lists.js` fills `column_max_widths` of a list from what is in its rows and leaves the rest to ERPNext. Widths that a person dragged (`col.df.width`) stay.
- `mhtheme/public/js/flow/returns.js` says what a return does, for the four documents that can be one.
- `mhtheme/public/js/reports/` changes how a report looks. `index.js` wraps ERPNext's own report class, and ERPNext still runs, prints and exports it. `direction.js` corrects its table in Arabic.
- `mhtheme/public/js/slides.js` gives everything that scrolls sideways the same edges, arrows and keys.
- `mhtheme/public/js/charts.js` lets the colours of the theme into the charts of ERPNext.
- `mhtheme/public/js/modules.js` decides which module a page belongs to and how each module opens.
- `mhtheme/public/js/tabs/` holds the tabs: `places.js` turns a route into a tab, `store.js` keeps the open ones, `index.js` moves between them, closes and draws them. ERPNext keeps documents that are not saved in memory (`locals`), and the tabs rely on that. `mhtheme/public/js/motion.js` holds the movement.
- `mhtheme/modules.py` holds the colour of every module and the fields that always show, with what the site chose instead. `mhtheme/public/js/settings.js` draws them on the page of Mhtheme Settings, and `mhtheme/public/js/flow/kept.js` keeps those fields on the first page of a document.
- `mhtheme/public/js/flow/essentials.js` moves the date and the accounting dimensions (`modules.dimensions()`) to the top of a document. The fields stay ERPNext's own, a hidden marker keeps their old place, and `grids.js` adds the same dimensions to the lines of a Journal Entry.
- `mhtheme/company.py` and `mhtheme/public/js/flow/company.js` clean a draft that goes to another company. The server only reads: it says which names belong to another company (`OWNED`, plus accounting dimensions with a company) and what the new one has instead. Employees and linked documents are left alone. It runs only on sites with more than one company.
- `mhtheme/public/js/flow/original.js` builds on the attachment preview of Frappe 16. Files for a document that is not saved wait in memory by its name, and the `rename` event of the first save uploads them through `upload_file`. Where Frappe has no preview (15), it does nothing.
- `mhtheme/login_art.py` builds the picture beside the sign-in form from the module colours and the drawings in `icons.js`.
- `mhtheme/order_page.py` and `mhtheme/www/order-status.html` are the customer's page and its link.
- `mhtheme/palette.py` and `mhtheme/theme.py` build the colours of buttons and backgrounds from Mhtheme Settings. `--mh-brand*` is the one colour of actions, on every page. `--mh-hue`, `--mh-on-hue`, `--mh-hue-ink` and `--mh-tint` are the colour of a module, only for its pictures and marks. `--mh-rail*`, `--mh-frame` and `--mh-field*` are the frame and the fields.
- The colours to choose are `SCHEMES` in `mhtheme/palette.py`. The stylesheet holds the one of the site, then a block for each other colour and font under `html.mh[data-mh-scheme="…"]` and `html.mh[data-mh-font="…"]`, so a person's own choice (`prefs.py`) needs no new request. `public/js/appearance.js` is the button at the top and the Switch Theme dialog, and `public/js/looks.js` is the cards that it shares with Mhtheme Settings. A chosen thing takes `--mh-select` with `--mh-brand-ink` on it, never a dark fill. Every button takes `--mh-button` and `--mh-button-round`.
- `patches/one_button_colour.py` moves a site that never chose a colour from Ink to Cobalt.
- The theme's own phrases have the translation context `Mhtheme`, in `mhtheme/translations/`.
- `mhtheme/terms/ar.csv` holds better Arabic names for ERPNext's own words. They are sent only to the screen of people who use the theme. A row in the Translation list of the site always wins, and print formats, exported files and data never change. `mhtheme/public/js/terms.js` does the same for words that reach the page already translated, such as the heads of a report.
- Spacing comes from the `--mh-space-*` values in `mhtheme/public/css/_tokens.scss`.
- Tests: `bench --site SITE run-tests --app mhtheme`

Rules of ERPNext: a document is submitted only through `confirm()` in `lines.py`, which refuses when its doctype has an active workflow. Call `check_approval()` before any other change that starts outside the form. `tests/test_rules.py` fails when code goes around this. Do not save a Workflow in a test: it adds a column, and the database then commits the test data.

`js/status.js` gives every status one of eight meanings, and `css/_status.scss` draws them. The colour names stay the ones ERPNext uses, so `green` there means "done" and is drawn blue. `STATUSES` in `theme.py` lists the statuses that read the same on every document.

Text sizes are the `--mh-t-*` variables in `css/_tokens.scss`. Buttons have two heights: 32 in a bar, 38 for the step of the page. `js/grids.js` measures what is in a child table and gives each column its width, and lets the table scroll when that does not fit, and `js/groups.js` keeps one group of the sidebar open.

Arabic: Frappe flips every physical `left` and `right` of the stylesheet for Arabic, also inside a rule for `[dir="rtl"]`. Write a rule once, for the left, or use logical properties.

Fonts: IBM Plex Sans Arabic (named Mhtheme Sans in our changed files), Cairo, Tajawal and Readex Pro, under the SIL Open Font License, and the riyal sign from the npm package `riyal` (MIT). All are included in `mhtheme/public/fonts` with their licences, and only the chosen one is loaded. `FONTS` in `theme.py` lists them. Every file must let Windows smooth letters at every size (the "gasp" table, `tests/test_fonts.py`), and a changed file needs a new folder (`fonts/v2`), because browsers keep fonts by address.
