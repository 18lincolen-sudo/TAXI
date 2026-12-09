import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export const PASSENGER_LANGUAGES = ['he', 'en', 'ru', 'fr', 'am'] as const;
export type PassengerLanguage = typeof PASSENGER_LANGUAGES[number];

export const passengerLanguageNames: Record<PassengerLanguage, string> = {
    he: 'עברית',
    en: 'English',
    ru: 'Русский',
    fr: 'Français',
    am: 'አማርኛ'
};

const LANGUAGE_STORAGE_KEY = 'taxi_passenger_language';

const messages: Record<Exclude<PassengerLanguage, 'he'>, Record<string, string>> = {
    en: {
        'עמוד לא נמצא': 'Page not found',
        'העמוד לא נמצא': 'The page was not found',
        'העמוד שחיפשת אינו קיים או שהוסר.': 'The page you are looking for does not exist or has been removed.',
        'חזרה לדף הבית': 'Back to home',
        'שלום': 'Hello',
        'נוסע': 'Passenger',
        'הנסיעות שלך במקום אחד': 'Your rides in one place',
        'נסיעות בחשבון': 'rides on your account',
        'לאן נוסעים?': 'Where are you going?',
        'ממשיכים להזמנת נסיעה': 'Continue to book a ride',
        'מעקב נסיעה': 'Track a ride',
        'צפה בהזמנות פעילות': 'View active rides',
        'הפרופיל שלי': 'My profile',
        'הגדרות והיסטוריה': 'Settings and history',
        'TAXIPRO · הדרך הפשוטה להזמין': 'TAXIPRO · A simple way to book',
        'דברו את כתובת האיסוף': 'Speak the pickup address',
        'דברו את כתובת היעד': 'Speak the destination address',
        'אשרו את ההזמנה בקול': 'Confirm the booking by voice',
        'לאישור בקול, לחצו ואמרו: אשר הזמנה.': 'To confirm by voice, tap and say in Hebrew: "אשר הזמנה".',
        'מאזינים...': 'Listening...',
        'זיהוי דיבור אינו זמין בדפדפן זה. נסו Chrome או Edge מעודכנים.': 'Speech recognition is unavailable in this browser. Try the latest Chrome or Edge.',
        'הגישה למיקרופון נדחתה. לחצו על סמל המנעול בשורת הכתובת ואפשרו שימוש במיקרופון.': 'Microphone access was denied. Click the lock icon in the address bar and allow microphone access.',
        'לא נמצא מיקרופון זמין. בדקו את החיבור והרשאות הדפדפן.': 'No microphone was found. Check the connection and browser permissions.',
        'לא זוהו מילים. לחצו על המיקרופון ונסו שוב.': 'No speech detected. Tap the microphone and try again.',
        'זיהוי הדיבור נכשל. בדקו את החיבור ונסו שוב.': 'Speech recognition failed. Check your connection and try again.',
        'לא ניתן להפעיל את המיקרופון. בדקו את הרשאות הדפדפן ונסו שוב.': 'Could not start the microphone. Check browser permissions and try again.',
        'זיהוי דיבור זמין בגרסאות עדכניות של Chrome ו-Edge.': 'Speech recognition is available in recent versions of Chrome and Edge.',
        'לא זוהתה פקודת אישור. אמרו „אשר הזמנה” כדי לשלוח את ההזמנה.': 'Confirmation was not recognized. Say "אשר הזמנה" in Hebrew to submit the booking.',
        'חסרים פרטים בהזמנה. בדקו את השדות המסומנים לפני האישור.': 'Some booking details are missing. Check the marked fields before confirming.',
        'יש לחשב מחיר לפני שליחת ההזמנה.': 'Calculate the price before submitting the booking.',
        'השמעת ברכת פתיחה': 'Play welcome greeting',
        'הברכה הושמעה': 'Greeting played',
        'משמיעים ברכה...': 'Playing greeting...',
        'ההקראה הקולית אינה נתמכת בדפדפן זה.': 'Speech synthesis is not supported in this browser.',
        'לא ניתן להשמיע את הברכה. נסו שוב.': 'Could not play the greeting. Try again.',
        'יודעים לאן? אנחנו נעזור עם הדרך.': 'Know where you are going? We can help.',
        'מזינים נקודת איסוף ויעד, בודקים את פרטי הנסיעה וממשיכים להזמנה.': 'Enter your pickup and destination, review the ride details, and continue to booking.',
        'איך זה עובד?': 'How does it work?',
        'ניווט ראשי לנוסע': 'Main passenger navigation',
        'ראשי': 'Home',
        'הזמנה': 'Booking',
        'פרופיל': 'Profile',
        'נסיעה בראש שקט': 'A smoother ride',
        'הדרך שלך מתחילה כאן': 'Your journey starts here',
        'מונית בדרך.': 'A taxi is on its way.',
        'המחיר ברור.': 'The price is clear.',
        'מזינים איסוף ויעד, בודקים את פרטי הנסיעה וממשיכים להזמנה — בתהליך פשוט וברור.': 'Enter your pickup and destination, review the ride details, and continue to book in a simple, clear process.',
        'פרטי מחיר לפני שליחת ההזמנה': 'Price details before you submit',
        'איסוף ויעד במקום אחד': 'Pickup and destination in one place',
        'מעקב ועדכונים על מצב הנסיעה': 'Ride tracking and status updates',
        'המסלול שלך': 'Your route',
        'איסוף': 'Pickup',
        'הנקודה שלך': 'Your location',
        'יעד': 'Destination',
        'הדרך פתוחה': 'Your destination',
        'מתחילים לנסוע': 'Ready to ride',
        'איך תרצו להמשיך?': 'How would you like to continue?',
        'התחברו לחשבון קיים או צרו חשבון חדש בכמה צעדים.': 'Sign in to your account or create a new one in a few steps.',
        'התחברות לחשבון': 'Sign in',
        'יצירת חשבון חדש': 'Create an account',
        'בחירת כרטיס': 'Choose a slide',
        'השהה החלפה אוטומטית': 'Pause auto-rotation',
        'המשך החלפה אוטומטית': 'Resume auto-rotation',
        'הכניסה מאובטחת באמצעות קוד חד־פעמי לוואטסאפ.': 'Sign-in is secured with a one-time code sent via WhatsApp.',
        'הכניסה מאובטחת באמצעות שליחת הודעה מחשבון הוואטסאפ שלך.': 'Sign-in is verified when you send a message from your WhatsApp account.',
        'המתנה לאימות בוואטסאפ': 'Waiting for WhatsApp verification',
        'הזינו את מספר הטלפון שלכם ושלחו הודעת אימות מחשבון הוואטסאפ הזה': 'Enter your phone number, then send a verification message from that WhatsApp account.',
        'שלחו את ההודעה המוכנה בוואטסאפ. נחזור למסך זה ונשלים את ההתחברות אוטומטית.': 'Send the prepared WhatsApp message. Return here and sign-in will complete automatically.',
        'פתיחת וואטסאפ ושליחת הודעת אימות': 'Open WhatsApp and send the verification message',
        'התחברות מהירה בוואטסאפ': 'Quick sign-in with WhatsApp',
        'פתיחת הודעת האימות שוב': 'Open the verification message again',
        'ביטול ושינוי מספר טלפון': 'Cancel and change phone number',
        'יש לאפשר פתיחת חלונות כדי להמשיך לוואטסאפ': 'Allow pop-ups to continue to WhatsApp.',
        'שגיאה בהתחברות לוואטסאפ': 'Could not start WhatsApp sign-in.',
        'לא ניתן להשלים את ההתחברות': 'Could not complete sign-in.',
        'מספר הטלפון המאומת אינו תקין': 'The verified phone number is invalid.',
        'שגיאה באימות וואטסאפ': 'WhatsApp verification failed.',
        'שאלות נפוצות': 'FAQ',
        'אודות': 'About',
        'שירותים': 'Services',
        'פרטיות': 'Privacy',
        'השוואת אפשרויות': 'Compare options',
        'פרטיות נוסעים (טיוטה לעיון)': 'Passenger privacy (draft for review)',
        'נסיעות חכמות, יחד ובקלות': 'Smart rides, together and with ease',
        'מתכננים נסיעה.': 'Plan your ride.',
        'יודעים למה לצפות.': 'Know what to expect.',
        'רואים אומדן מחיר לפני שליחת בקשת הנסיעה, ועוקבים אחר הסטטוס ופרטי הנהג כשהם זמינים.': 'Review a fare estimate before submitting a request, then check the status and driver details when available.',
        'אומדן מחיר לפני שליחת בקשת הנסיעה': 'Fare estimate before submitting a request',
        'סטטוס ופרטי נהג כשהם זמינים': 'Status and driver details when available',
        'בלי לנחש.': 'Without the guesswork.',
        'TAXIPRO · למה אנחנו כאן': 'TAXIPRO · Why we are here',
        'TAXIPRO נבנתה כדי להפוך את הזמנת הנסיעה לברורה יותר: פרטי מסלול, אומדן מחיר ועדכוני הזמנה במקום אחד.': 'TAXIPRO was built to make booking clearer: route details, a fare estimate, and booking updates in one place.',
        'TAXIPRO נבנתה סביב רעיון פשוט: הזמנת נסיעה לא צריכה להשאיר את הנוסעים לנחש. אנחנו מרכזים את פרטי המסלול, אומדן המחיר והעדכונים הזמינים, כדי שיהיה ברור מה ידוע ומה השלב הבא.': 'TAXIPRO is built around a simple idea: booking a ride should not leave passengers guessing. We bring together route details, a fare estimate, and available updates, so it is clear what is known and what comes next.',
        'החזון שלנו: פחות אי-ודאות בדרך': 'Our vision: less uncertainty along the way',
        'פחות סימני שאלה': 'Fewer unanswered questions',
        'פרטי האיסוף והיעד מרוכזים בהזמנה אחת, כך שאפשר לבדוק את המסלול לפני ששולחים בקשה.': 'Pickup and destination details are collected in one booking, so you can review the route before sending a request.',
        'אומדן לפני הבקשה': 'An estimate before the request',
        'רואים את אומדן המחיר שחושב למסלול לפני שליחת הבקשה, בלי להציג אותו כמחיר סופי מובטח.': 'Review the route estimate before submitting the request; it is not presented as a guaranteed final price.',
        'מידע כשהוא זמין': 'Information when available',
        'אחרי שליחת הבקשה אפשר לבדוק את סטטוס ההזמנה ואת פרטי הנהג שמופיעים בה.': 'After submitting a request, you can check its status and any driver details shown.',
        'כלי נסיעה, בלי סימני שאלה מיותרים.': 'Ride tools, with fewer unanswered questions.',
        'מהזנת המסלול ועד בדיקת עדכוני ההזמנה: אלה הכלים הזמינים לנוסעי TAXIPRO באתר.': 'From entering a route to checking booking updates, these are the tools available to TAXIPRO passengers on the website.',
        'מזינים כתובות איסוף ויעד, מוסיפים הערות שימושיות לנהג ושולחים בקשת נסיעה דרך האתר.': 'Enter pickup and destination addresses, add useful notes for the driver, and submit a ride request on the website.',
        'אפשר לציין מועד רצוי, מספר נוסעים וכמות מזוודות כדי לרכז את פרטי הנסיעה בבקשה.': 'Add a preferred time, passenger count, and luggage details to the request.',
        'בודקים אומדן מחיר שחושב לפי פרטי המסלול לפני שליחת הבקשה. האומדן אינו מחיר סופי מובטח.': 'Review the route-based fare estimate before submitting the request. The estimate is not a guaranteed final price.',
        'במסך המעקב מוצגים הסטטוס ופרטי הנהג כשהם זמינים; בפרופיל אפשר לעיין בהיסטוריית הנסיעות.': 'The tracking screen shows the status and driver details when available; ride history is available in your profile.',
        'להזמנת נסיעה עכשיו': 'Book a ride now',
        'TAXIPRO מול הזמנה טלפונית: השוואת אפשרויות לנוסעים': 'TAXIPRO vs phone booking: options for passengers',
        'השוואה עניינית בין הזמנה באתר TAXIPRO להזמנה טלפונית: פרטי הזמנה, אומדן מחיר, מעקב והיסטוריה.': 'A practical comparison of booking on the TAXIPRO website and by phone: booking details, fare estimates, tracking, and history.',
        'אתר או שיחת טלפון?': 'Website or phone call?',
        'משווים את דרך ההזמנה.': 'Compare the booking options.',
        'הנה ההבדלים בין מילוי בקשה באתר לבין הזמנה טלפונית. השירות והמידע בתחנות טלפוניות עשויים להשתנות מתחנה לתחנה.': 'Here are the differences between submitting a request on the website and booking by phone. Phone service and information may vary by taxi station.',
        'השוואת הזמנה באתר TAXIPRO להזמנה טלפונית': 'Comparison of booking on the TAXIPRO website and by phone',
        'נושא': 'Feature',
        'הזמנה באתר TAXIPRO': 'Book on the TAXIPRO website',
        'הזמנה טלפונית': 'Book by phone',
        'איך שולחים בקשת נסיעה?': 'How do you submit a ride request?',
        'ממלאים באתר את פרטי האיסוף, היעד והנסיעה.': 'Enter pickup, destination, and ride details on the website.',
        'מוסרים את פרטי הנסיעה בשיחה עם התחנה.': 'Provide ride details in a call to the taxi station.',
        'מידע על מחיר לפני הבקשה': 'Price information before requesting',
        'אפשר לבדוק אומדן מחיר שמחושב למסלול לפני שליחת הבקשה.': 'Review a route-based fare estimate before submitting the request.',
        'אפשר לברר בשיחה; הצגת אומדן כתוב תלויה בתחנה.': 'You can ask during the call; a written estimate depends on the station.',
        'תכנון מועד ופרטי נסיעה': 'Scheduling and ride details',
        'אפשר לציין מועד, מספר נוסעים, מזוודות והערות בטופס.': 'Enter a preferred time, passenger count, luggage, and notes in the form.',
        'מתאמים את הפרטים בשיחה; אופן התיעוד תלוי בתחנה.': 'Arrange details by phone; record-keeping depends on the station.',
        'בדיקת סטטוס ופרטי נהג': 'Checking status and driver details',
        'במסך המעקב מוצגים הסטטוס ופרטי הנהג כשהם זמינים.': 'The tracking screen shows status and driver details when available.',
        'מבררים מול התחנה או הנהג, בהתאם לשירות הזמין.': 'Check with the station or driver, depending on the service.',
        'היסטוריית נסיעות': 'Ride history',
        'אפשר לעיין בהזמנות ובהיסטוריה באזור פרופיל הנוסע.': 'View bookings and ride history in your passenger profile.',
        'שמירת פרטי נסיעה קודמת תלויה בתחנה.': 'Whether previous ride details are kept depends on the station.',
        'ההשוואה מתארת את הכלים המובנים באתר ואת אופן ההזמנה הטלפונית באופן כללי; היא אינה קובעת שכל תחנה פועלת באותה דרך. מחיר TAXIPRO מוצג כאומדן בלבד, והתשלום מתבצע ישירות מול הנהג.': 'This comparison describes the website tools and phone booking in general; taxi stations may operate differently. TAXIPRO prices are estimates only, and payment is made directly to the driver.',
        'רוצים לבדוק מסלול?': 'Want to check a route?',
        'מזינים את פרטי הנסיעה ורואים את האומדן לפני שליחת הבקשה.': 'Enter your ride details to review an estimate before submitting a request.',
        'איך נוכל לעזור?': 'How can we help?',
        'המשך להזמנה': 'Continue to booking',
        'מגזין מוניות ישראלי': 'An Israeli taxi magazine',
        'באתר אפשר לבדוק את פרטי הנסיעה ואת אומדן המחיר לפני שליחת בקשה.': 'On the website, review ride details and a fare estimate before submitting a request.',
        'אפשר לבחור תמריץ של 0, 5, 10 או 20 ש״ח לבקשה': 'Choose an incentive of ₪0, ₪5, ₪10, or ₪20 for the request',
        'TAXIPRO — תכנון והזמנת נסיעה': 'TAXIPRO — Plan and book a ride',
        'נסיעות חכמות, יחד ובקלות — בלי ניחושים על המחיר, בלי חוסר ודאות על הנהג.': 'Smart rides, together and with ease — less guesswork about the estimate and more clarity about driver updates.',
        'מזינים נקודת איסוף ויעד, בודקים את פרטי הנסיעה ואת האומדן למחיר, וממשיכים לשליחת בקשת הזמנה. האומדן והאפשרויות שיוצגו עשויים להשתנות בהתאם למסלול ולפרטי ההזמנה.': 'Enter your pickup and destination, review the ride details and fare estimate, then submit a ride request. Estimates and available options may vary by route and booking details.',
        'המחיר המוצג הוא אומדן בלבד. התשלום מתבצע ישירות מול הנהג; האתר אינו גובה תשלום מהנוסע.': 'The displayed price is an estimate only. Payment is made directly to the driver; the website does not charge passengers.',
        'שקיפות לפני שמתחייבים': 'Transparency before you commit',
        'רואים את פרטי המסלול ואת אומדן המחיר לפני ששולחים בקשת הזמנה — לא אחרי.': 'Review route details and a fare estimate before submitting a ride request.',
        'בלי תלות בטלפון ובהמתנה': 'No need to wait on the phone',
        'ממלאים ושולחים את פרטי הבקשה באתר, בלי להמתין למענה בקו טלפוני. זמן קבלת המענה מהנהג עשוי להשתנות.': 'Fill in and submit request details on the website without waiting for a phone line. Driver response times may vary.',
        'ביטחון עד שהמונית מגיעה': 'Updates while you wait',
        'אחרי שליחת ההזמנה אפשר לעקוב אחר הסטטוס ולבדוק פרטי נהג ומיקום כשהם זמינים.': 'After submitting a ride request, check its status, driver details, and location when available.',
        'הכירו את הסיבה להקמת TAXIPRO ואת העקרונות שמנחים את חוויית הזמנת הנסיעה: שקיפות, פשטות ועדכונים כשהם זמינים.': 'Learn why TAXIPRO was created and the principles behind its ride-booking experience: transparency, simplicity, and updates when available.',
        'אתר להזמנת נסיעות שמציג פרטי מסלול, אומדן מחיר ועדכוני הזמנה.': 'A ride-booking website that shows route details, fare estimates, and booking updates.',
        'הקמנו את TAXIPRO כי הזמנת מונית לא צריכה להיות ניחוש.': 'We created TAXIPRO because booking a taxi should not be a guessing game.',
        'רצינו שכל נוסע בישראל יידע מראש מה המסלול ומה האומדן למחיר, ויוכל לבדוק מתי המונית בדרך כשמידע כזה זמין — בלי להתקשר לתחנה ובלי לחכות למענה. TAXIPRO מרכזת את פרטי ההזמנה והעדכונים הזמינים במקום אחד, כדי שיהיה קל להבין מה השלב הבא.': 'We wanted passengers to see their route and fare estimate in advance, and check when a taxi is on its way when that information is available — without calling a station and waiting for an answer. TAXIPRO brings booking details and available updates together, so it is easier to know what comes next.',
        'למה TAXIPRO': 'Why TAXIPRO',
        'השוואת אפשרויות להזמנת נסיעה | TAXIPRO': 'Compare ride-booking options | TAXIPRO',
        'השוואה בין הזמנה באתר TAXIPRO, הזמנה טלפונית לתחנה ועצירת מונית ברחוב.': 'Compare booking on the TAXIPRO website, calling a taxi station, and hailing a taxi on the street.',
        'למה TAXIPRO לעומת הדרך הישנה להזמין מונית?': 'How does TAXIPRO compare with traditional ways to get a taxi?',
        'הנה השוואה בין הזמנה דרך TAXIPRO, שיחה לתחנת מוניות ועצירת מונית ברחוב. השירות והמידע בתחנות טלפוניות משתנים מתחנה לתחנה.': 'Compare booking through TAXIPRO, calling a taxi station, and hailing a taxi. Phone service and information vary by station.',
        'השוואת TAXIPRO להזמנה טלפונית ולעצירת מונית ברחוב': 'Comparison of TAXIPRO, phone booking, and hailing a taxi',
        'הזמנה טלפונית לתחנה': 'Call a taxi station',
        'עצירת מונית ברחוב': 'Hail a taxi',
        'בדיקת מחיר לפני אישור': 'Check the price before confirming',
        'אומדן מחיר מוצג לפני שליחת הבקשה; הוא עשוי להשתנות ואינו מחיר סופי מובטח.': 'A fare estimate is shown before submitting a request; it may vary and is not a guaranteed final price.',
        'המידע על המחיר תלוי בתחנה ובנסיעה; כדאי לברר מראש.': 'Price information depends on the station and trip; check in advance.',
        'המחיר אינו מוצג מראש באתר; כדאי לברר מול הנהג לפני הנסיעה.': 'A price is not shown on a website in advance; check with the driver before the ride.',
        'זמן המתנה למענה': 'Waiting for a response',
        'אפשר למלא ולשלוח בקשה באתר בלי להמתין למענה בקו טלפוני. זמן קבלת המענה מהנהג עשוי להשתנות.': 'Submit a request on the website without waiting on a phone line. Driver response times may vary.',
        'תלוי בזמינות התחנה ובעומס בקו.': 'Depends on station availability and phone-line traffic.',
        'תלוי בזמינות מונית פנויה בסביבה.': 'Depends on whether a taxi is available nearby.',
        'מעקב סטטוס ופרטי נהג': 'Track status and driver details',
        'אפשר לבדוק סטטוס, פרטי נהג ומיקום במפה כשהמידע זמין.': 'Check status, driver details, and map location when available.',
        'העדכונים תלויים בתחנה ובנהג.': 'Updates depend on the station and driver.',
        'לא רלוונטי לפני בחירת מונית.': 'Not applicable before choosing a taxi.',
        'ציון פרטי נסיעה מראש': 'Enter ride details in advance',
        'בטופס אפשר לציין נוסעים, מטען והערות לנהג.': 'The form lets you enter passenger and luggage details and notes for the driver.',
        'אפשר למסור את הפרטים בשיחה; התיעוד תלוי בתחנה.': 'Details can be shared by phone; record-keeping depends on the station.',
        'אין טופס להזנת הפרטים מראש.': 'There is no form for entering details in advance.',
        'היסטוריית נסיעות וחשבון אישי': 'Ride history and personal account',
        'הזמנות והיסטוריה זמינות בפרופיל הנוסע.': 'Bookings and ride history are available in the passenger profile.',
        'שמירת פרטים תלויה בתחנה.': 'Whether details are saved depends on the station.',
        'לא נשמרת היסטוריה באתר.': 'No ride history is saved on a website.',
        'ההשוואה כללית ואינה מתארת כל תחנה או כל מקרה. האפשרויות והמחיר שיוצגו ב-TAXIPRO עשויים להשתנות בהתאם למסלול ולפרטי ההזמנה. המחיר המוצג הוא אומדן בלבד; התשלום מתבצע ישירות מול הנהג.': 'This is a general comparison and does not describe every station or situation. TAXIPRO options and prices may vary by route and booking details. The displayed price is an estimate only; payment is made directly to the driver.',
        'רוצים להתחיל לתכנן?': 'Ready to start planning?',
        'חזרה': 'Back',
        'TAXIPRO · כניסה מאובטחת': 'TAXIPRO · Secure sign-in',
        'בואו נכיר!': 'Welcome!',
        'ברוכים השבים!': 'Welcome back!',
        'אימות קוד': 'Code verification',
        'הזינו את מספר הטלפון להמשך': 'Enter your phone number to continue',
        'נשלח עבורכם קוד לוואטסאפ:': 'A code was sent to your WhatsApp:',
        'שם מלא': 'Full name',
        'מספר טלפון': 'Phone number',
        'קוד אימות (6 ספרות)': 'Verification code (6 digits)',
        'המשך לוואטסאפ': 'Continue to WhatsApp',
        'אמת והמשך': 'Verify and continue',
        'שינוי מספר טלפון': 'Change phone number',
        'פרטי נסיעה ברורים': 'Clear ride details',
        'מגדירים נקודת איסוף ויעד, ומוסיפים את הפרטים החשובים לנסיעה.': 'Set a pickup and destination, then add important ride details.',
        'מידע לפני שממשיכים': 'Information before you continue',
        'פרטי המחיר שמחושבים להזמנה מוצגים לפני שליחת הבקשה.': 'The calculated price details are shown before you submit your request.',
        'עדכונים לאורך הדרך': 'Updates along the way',
        'לאחר יצירת הזמנה אפשר לעקוב אחר הסטטוס ופרטי הנהג הזמינים.': 'After booking, you can track the status and available driver details.',
        'חזרה לעמוד הראשי': 'Back to main page',
        'נסיעה מתחילה': 'Every ride starts',
        'בתכנון ברור.': 'with a clear plan.',
        'TAXIPRO מרכזת את פרטי ההזמנה, המידע על הנסיעה והעדכונים הזמינים — כדי שיהיה קל להבין מה השלב הבא.': 'TAXIPRO brings together booking details, ride information, and available updates, so it is easy to know what comes next.',
        'עקרונות השירות': 'Service overview',
        'מוכנים לתכנן את הנסיעה?': 'Ready to plan your ride?',
        'אפשר להתחיל בהזמנה או להכיר את האפשרויות לנוסעים.': 'Start a booking or learn about the options available to passengers.',
        'להזמנת נסיעה': 'Book a ride',
        'לשירותים': 'View services',
        'הזמנת נסיעה': 'Ride booking',
        'מזינים את כתובת האיסוף והיעד, מוסיפים פרטים רלוונטיים וממשיכים בתהליך ההזמנה.': 'Enter pickup and destination addresses, add relevant details, and continue with your booking.',
        'תכנון מועד': 'Schedule a ride',
        'בוחרים תאריך ושעה לנסיעה ומעדכנים את פרטי הנוסעים והמטען.': 'Choose a ride date and time, and enter passenger and luggage details.',
        'בדיקת פרטי המחיר': 'Review price details',
        'צופים בפרטי המחיר שמחושבים למסלול לפני שליחת בקשת הנסיעה.': 'Review the calculated route price before submitting your ride request.',
        'מעקב והיסטוריה': 'Tracking and history',
        'עוקבים אחר סטטוס הזמנה פעילה ובודקים את היסטוריית הנסיעות בחשבון.': 'Track an active booking and view ride history in your account.',
        'שירותי נוסעים · TAXIPRO': 'Passenger services · TAXIPRO',
        'השירותים שלנו': 'Our services',
        'הדרך שלך, צעד אחר צעד.': 'Your journey, step by step.',
        'כל מה שצריך כדי לתכנן נסיעה, לשלוח הזמנה ולעקוב אחר הפרטים — בממשק אחד.': 'Everything you need to plan a ride, submit a booking, and follow its details—in one interface.',
        'אפשרויות הנסיעה': 'Ride options',
        'מתחילים בהזמנה?': 'Ready to book?',
        'הזינו את פרטי המסלול כדי לראות את השלבים הבאים.': 'Enter your route details to see the next steps.',
        'מגדירים מסלול': 'Set your route',
        'מזינים נקודת איסוף ויעד, ויכולים להוסיף כתובות מדויקות והערות לנהג.': 'Enter a pickup and destination, with optional exact addresses and notes for the driver.',
        'בוחרים מועד': 'Choose a time',
        'מציינים תאריך ושעה ומעדכנים את מספר הנוסעים ופרטי המטען.': 'Choose a date and time, then enter the number of passengers and luggage details.',
        'בודקים מחיר': 'Review the price',
        'רואים את פרטי המחיר שמחושבים למסלול לפני שליחת בקשת הנסיעה.': 'See the calculated price details before submitting your ride request.',
        'עוקבים אחרי ההזמנה': 'Track your booking',
        'לאחר יצירת הזמנה אפשר לראות את הסטטוס ואת פרטי הנהג הזמינים.': 'After booking, you can view the status and available driver details.',
        'חוזרים לפרטים': 'Review your details',
        'בפרופיל הנוסע אפשר לעיין בהיסטוריית הנסיעות ובהתראות שנשמרו בחשבון.': 'View ride history and saved notifications in your passenger profile.',
        'מנהלים פרופיל': 'Manage your profile',
        'פרטי החשבון והעדפות הנוסע מרוכזים באזור אישי אחד.': 'Your account details and passenger preferences are gathered in one place.',
        'TAXIPRO · מידע לנוסעים': 'TAXIPRO · Passenger information',
        'כל פרטי הנסיעה.': 'Every ride detail.',
        'במקום אחד.': 'In one place.',
        'מהזנת המסלול ועד עדכוני ההזמנה — כך נראים השלבים והכלים הזמינים לנוסעי TAXIPRO.': 'From entering your route to booking updates—see the steps and tools available to TAXIPRO passengers.',
        'האפשרויות והפרטים שיוצגו עשויים להשתנות בהתאם למסלול ולמצב ההזמנה.': 'Available options and details may vary by route and booking status.',
        'מלאו את פרטי המסלול כדי לראות את השלבים הבאים.': 'Enter your route details to see the next steps.',
        'איך נוכל לעזור? 🤔': 'How can we help? 🤔',
        'תשובות קצרות לשאלות על הזמנה, תשלום, מעקב ופרטי החשבון.': 'Quick answers about booking, payment, tracking, and account details.',
        'רוצים להמשיך להזמנה?': 'Ready to continue with your booking?',
        'אפשר לחזור לעמוד הראשי ולהמשיך להזמנה או להתחבר לחשבון הנוסע.': 'Return to the main page to book a ride or sign in to your passenger account.',
        'פתיחת האפליקציה': 'Open the app',
        'טוען...': 'Loading...',
        'טוען נתונים...': 'Loading data...',
        'לא ניתן לטעון את היסטוריית הנסיעות כרגע.': 'Ride history is currently unavailable.',
        'הזמן מונית': 'Book a taxi',
        'שלום, אורח': 'Hello, guest',
        'התחבר כדי לשמור נסיעות ולצבור הטבות': 'Sign in to save rides and access account features',
        'אין התראות חדשות': 'No new notifications',
        'אין היסטוריית נסיעות': 'No ride history',
        'נסיעות שהושלמו': 'Completed rides',
        'הוצאות בנסיעות שהושלמו': 'Spending on completed rides',
        'נסיעות אחרונות': 'Recent rides',
        'אין נסיעות עדיין': 'No rides yet',
        'הזמן את הנסיעה הראשונה שלך ←': 'Book your first ride →',
        'הכל': 'All',
        'סקירה': 'Overview',
        'נסיעות': 'Rides',
        'התראות': 'Notifications',
        'הגדרות': 'Settings',
        'התנתק': 'Sign out',
        'ערוך פרטים': 'Edit details',
        'שמור שינויים': 'Save changes',
        'ביטול': 'Cancel',
        'לא נמצאו הזמנות': 'No bookings found',
        'ממתין': 'Pending',
        'מחפש נהג': 'Finding a driver',
        'נהג שובץ': 'Driver assigned',
        'בנסיעה': 'In progress',
        'הושלם': 'Completed',
        'בוטל': 'Cancelled',
        'קישור שגוי': 'Invalid link',
        'מזהה ההזמנה חסר. לא ניתן לדרג נסיעה ללא קישור תקין.': 'The booking ID is missing. A valid link is required to rate a ride.',
        'תודה!': 'Thank you!',
        'המשוב שלך עוזר לנו להשתפר ולהציע שירות טוב יותר.': 'Your feedback helps us improve our service.',
        'דרג את הנסיעה': 'Rate your ride',
        'איך הייתה הנסיעה?': 'How was your ride?',
        'גרוע': 'Poor',
        'לא טוב': 'Not good',
        'בסדר': 'Okay',
        'טוב': 'Good',
        'מצוין!': 'Excellent!',
        'הערות נוספות (אופציונלי)': 'Additional comments (optional)',
        'ספר לנו עוד על החוויה שלך...': 'Tell us more about your experience...',
        'שולח...': 'Sending...',
        'שלח דירוג': 'Submit rating',
        'דלג בינתיים': 'Skip for now',
        'חזרה למגזין': 'Back to the blog',
        'שתף מאמר': 'Share article',
        'נכתב על ידי': 'Written by',
        'צריכים נסיעה? אל תתבססו על שמועות.': 'Need a ride? Check the details for yourself.',
        'הזמן עכשיו': 'Book now',
        'מגזין המוניות של ישראל 🚕': 'Israel Taxi Magazine 🚕',
        'חזרה למגזין המוניות': 'Back to the taxi magazine'
        ,'מידע ושירות לנוסעים': 'Passenger information and services'
        ,'מעבר לפרופיל ולהתראות': 'Open profile and notifications'
        ,'התנתקות': 'Sign out'
        ,'נא להזין שם מלא': 'Please enter your full name'
        ,'שגיאה בשליחת הקוד': 'Could not send the code'
        ,'שגיאה בתקשורת לשליחת קוד': 'Communication error while sending the code'
        ,'נא להזין קוד בן 6 ספרות': 'Enter the 6-digit code'
        ,'קוד שגוי': 'Incorrect code'
        ,'שגיאה באימות קוד': 'Could not verify the code'
        ,'ישראל ישראלי': 'Full name'
        ,'הזמנה ממתינה לאישור תשלום מהתחנה. נעקב ונדרג אותך אחרי האישור.': 'The booking is waiting for payment approval. We will update you after approval.'
        ,'ממתין לאישור': 'Awaiting approval'
        ,'לא הצלחנו לזהות את המיקום שלך. ודא שהרשאות המיקום מאושרות.': 'We could not detect your location. Check that location access is enabled.'
        ,'זיהוי מיקום לא נתמך בדפדפן זה': 'Location detection is not supported in this browser'
        ,'הזמנתך הושלמה!': 'Your booking is complete!'
        ,'מספר הזמנה:': 'Booking number:'
        ,'נסיעה בדרך למציאת נהג. נשלח לך עדכון כשהיא שובצה.': 'We are finding a driver for your ride. We will notify you when one is assigned.'
        ,'מעקב הזמנה': 'Track a booking'
        ,'הנהג בדרך': 'Driver en route'
        ,'תאריך איסוף': 'Pickup date'
        ,'שעת איסוף': 'Pickup time'
        ,'פרטי הנוסע והנסיעה': 'Passenger and ride details'
        ,'עיר': 'City'
        ,'בחר עיר...': 'Choose a city...'
        ,'כתובת מדויקת': 'Exact address'
        ,'הזן רחוב...': 'Enter street...'
        ,'מספר בניין': 'Building number'
        ,'למשל 12 או 12א': 'For example, 12 or 12A'
        ,'מספר הבניין ארוך מדי': 'Building number is too long'
        ,'מספר בניין לא תקין': 'Invalid building number'
        ,'מאיפה לאסוף אותך?': 'Where should we pick you up?'
        ,'זהה מיקום': 'Detect location'
        ,'מזהה עיר... נא לבחור עיר ידנית אם האיתור האוטומטי לא הצליח': 'Finding city... Select it manually if automatic detection fails'
        ,'פרטי נוסע וחשבון': 'Passenger and account details'
        ,'מידע על השירות': 'Service information'
        ,'טיוטה לעיון ולאישור משפטי': 'Draft for review and legal approval'
        ,'חשוב: זו אינה מדיניות מאושרת': 'Important: this policy is not approved'
        ,'איזה מידע הממשק עשוי לעבד?': 'What information may the interface process?'
        ,'לשם מה נדרש המידע?': 'Why is this information needed?'
        ,'מיקום ושירותים חיצוניים': 'Location and external services'
        ,'שמירה, גישה ובקשות בנושא מידע': 'Storage, access, and data requests'
        ,'להשלמה לפני פרסום': 'To be completed before publication'
        ,'לדף הבית': 'Home'
        ,'טיוטה — מועד אישור יתווסף לאחר השלמת הבדיקה.': 'Draft — the approval date will be added after review.'
        ,'איך מזמינים נסיעה?': 'How do I book a ride?'
        ,'איך מוצג מחיר הנסיעה?': 'How is the ride price displayed?'
        ,'אילו אמצעי תשלום מוצגים בהזמנה?': 'Which payment methods are available?'
        ,'אפשר לבחור תאריך ושעה מראש?': 'Can I choose a date and time in advance?'
        ,'איך עוקבים אחרי הזמנה?': 'How do I track a booking?'
        ,'איך מבטלים הזמנה?': 'How do I cancel a booking?'
        ,'איפה נמצאים פרטי החשבון והיסטוריית הנסיעות?': 'Where can I find my account details and ride history?'
        ,'אפשר להזין פרטים נוספים לנסיעה?': 'Can I add more details about the ride?'
        ,'מה לעשות אם פרטי ההזמנה לא מופיעים?': 'What should I do if the booking details do not appear?'
        ,'ממלאים את נקודת האיסוף והיעד, בוחרים מועד ומוסיפים את פרטי הנוסעים. לאחר בדיקת פרטי המחיר אפשר לשלוח את בקשת הנסיעה.': 'Enter the pickup and destination, choose a time, and add passenger details. Review the price before submitting the ride request.'
        ,'המערכת מחשבת ומציגה פרטי מחיר למסלול לפני שליחת ההזמנה. המחיר שמוצג הוא אומדן; בדקו את הפרטים הסופיים לפני אישור הנסיעה.': 'The system calculates and displays an estimated route price before you submit a booking. Review the final details before confirming the ride.'
        ,'בטופס ההזמנה מופיעות האפשרויות הזמינות, כגון מזומן, ביט/פייבוקס או כרטיס אשראי. התשלום מתבצע ישירות מול הנהג; האתר אינו גובה תשלום מהנוסע.': 'Available options, such as cash, Bit/Paybox, or credit card, are shown in the booking form. Payment is made directly to the driver; the website does not charge the passenger.'
        ,'כן. בשלב בחירת מועד הנסיעה ניתן להזין תאריך ושעה, ולאחר מכן להמשיך למילוי פרטי הנוסעים והנסיעה.': 'Yes. Choose a ride date and time, then continue to enter passenger and ride details.'
        ,'נכנסים למסך מעקב ההזמנה ומזינים את מספר ההזמנה ואת מספר הטלפון ששימש להזמנה. כשהמידע זמין, יוצגו שם סטטוס הנסיעה ופרטי הנהג.': 'Open the booking tracking page and enter the booking number and the phone number used for the booking. When available, the ride status and driver details will be shown.'
        ,'אם ביטול זמין עבור מצב ההזמנה, יופיע במסך המעקב כפתור לביטול. יש לאשר את הפעולה בחלון האישור.': 'If cancellation is available for the booking status, a cancel button will appear on the tracking page. Confirm the action in the dialog.'
        ,'לאחר התחברות אפשר לפתוח את פרופיל הנוסע ולעבור בין פרטי החשבון, הגדרות, התראות והיסטוריית נסיעות.': 'After signing in, open the passenger profile to view account details, settings, notifications, and ride history.'
        ,'כן. בטופס ניתן לציין מספר נוסעים, כמות מזוודות, מספר טיסה והערות לנהג. יש למלא רק את הפרטים הרלוונטיים להזמנה.': 'Yes. You can enter the number of passengers and bags, a flight number, and notes for the driver. Fill in only the details relevant to your booking.'
        ,'בדקו שמספר ההזמנה ומספר הטלפון שהוזנו תואמים להזמנה. אם המידע עדיין לא מופיע, אפשר לנסות שוב מאוחר יותר.': 'Check that the booking number and phone number match the booking. If the details still do not appear, try again later.'
        ,'שם מלא חייב להכיל לפחות 2 תווים': 'Full name must contain at least 2 characters'
        ,'מספר חייב להתחיל ב-05': 'The phone number must start with 05'
        ,'נא לבחור עיר איסוף': 'Please choose a pickup city'
        ,'נא לבחור עיר יעד': 'Please choose a destination city'
        ,'נא להזין עיר מוצא ועיר יעד לפני חישוב המחיר.': 'Enter the pickup and destination cities before calculating the price.'
        ,'יש להשלים את פרטי החובה לפני חישוב המחיר.': 'Complete the required booking details before calculating the price.'
        ,'שגיאה בחישוב מחיר': 'Could not calculate the price'
        ,'שגיאת תקשורת בחישוב מחיר': 'Communication error while calculating the price'
        ,'אירעה שגיאה בשליחת ההזמנה, אנא נסו שוב.': 'Could not submit the booking. Please try again.'
        ,'שגיאת תקשורת, אנא נסו שוב מאוחר יותר.': 'Communication error. Please try again later.'
        ,'🕐 ההזמנה ממתינה לאישור תשלום מהתחנה. נעדכן אותך לאחר האישור.': '🕐 The booking is waiting for payment approval. We will update you when it is approved.'
        ,'לפרופיל ולהיסטוריית הנסיעות': 'Profile and ride history'
        ,'הזמינו נסיעה נוספת': 'Book another ride'
        ,'נסיעה בטוחה ומהירה מחכה לך': 'Your ride is just a few steps away'
        ,'איפה?': 'Where?'
        ,'מתי?': 'When?'
        ,'פרטים': 'Details'
        ,'המשך לשלב הבא': 'Continue to the next step'
        ,'מתי לאסוף אותך?': 'When should we pick you up?'
        ,'להמשך': 'Continue'
        ,'שם הלקוח': 'Passenger name'
        ,'טלפון נייד': 'Mobile phone'
        ,'נוסעים': 'Passengers'
        ,'מזוודות': 'Bags'
        ,'טיסה (אופציונלי)': 'Flight (optional)'
        ,'הערות כלליות': 'Additional notes'
        ,'הערות לנהג (אפשר להשאיר ריק)': 'Notes for the driver (optional)'
        ,'אמצעי תשלום': 'Payment method'
        ,'התשלום מתבצע ישירות מול הנהג. האתר אינו גובה תשלום מהנוסע.': 'Payment is made directly to the driver. The website does not charge the passenger.'
        ,'סיכום מחיר': 'Price summary'
        ,'המחיר לא חושב אוטומטית — לחצו על „צפייה במחיר סופי” לחישוב ידני': 'The price was not calculated automatically. Select “View final price” to calculate it manually.'
        ,'מחיר הנסיעה': 'Ride price'
        ,'תמריץ לנהג': 'Driver incentive'
        ,'סה״כ לתשלום משוער': 'Estimated total'
        ,'עדכון המחיר (לאחר שינוי היעד)': 'Update price (after changing the destination)'
        ,'מחשב נתונים...': 'Calculating...'
        ,'צפה במחיר סופי': 'View final price'
        ,'אירעה שגיאה, נסו שוב.': 'Something went wrong. Please try again.'
        ,'שולחים את ההזמנה...': 'Submitting booking...'
        ,'יש לחשב מחיר': 'Calculate the price first'
        ,'הזמינו מונית עכשיו': 'Book a taxi now'
        ,'פרטי מסלול לפני שליחה': 'Route details before submitting'
        ,'צפייה בפרטי מחיר': 'Review price details'
        ,'בחירת מועד נסיעה': 'Choose a ride time'
        ,'פרטי המחיר, הנהג והנסיעה הזמינים יוצגו בהתאם להזמנה.': 'Available price, driver, and ride details will be shown for your booking.'
        ,'קראו עוד עלינו': 'Read more about us'
        ,'התנתק מהחשבון': 'Sign out of your account'
        ,'שמירת הפרופיל נכשלה': 'Could not save your profile'
        ,'כל עדכוני הנסיעות יופיעו כאן': 'Ride updates will appear here'
        ,'פרטים אישיים': 'Personal details'
        ,'ערוך': 'Edit'
        ,'אימייל': 'Email'
        ,'גרסה': 'Version'
        ,'אודות החברה': 'About the company'
        ,'TAXIPRO מרכזת את פרטי הזמנת הנסיעה, המידע על המסלול והעדכונים הזמינים בחשבון הנוסע.': 'TAXIPRO brings together booking details, route information, and available updates in the passenger account.'
        ,'מוקד שירות:': 'Customer service:'
        ,'אודות TAXIPRO': 'About TAXIPRO'
        ,'מדיניות פרטיות': 'Privacy policy'
        ,'היסטוריה': 'History'
        ,'נהג:': 'Driver:'
        ,'הזמנה לא נמצאה': 'Booking not found'
        ,'שגיאת תקשורת': 'Communication error'
        ,'האם לבטל את ההזמנה?': 'Cancel this booking?'
        ,'שגיאה בביטול': 'Could not cancel'
        ,'שגיאה בביטול ההזמנה': 'Could not cancel the booking'
        ,'נהג בדרך': 'Driver en route'
        ,'נהג ממתין': 'Driver waiting'
        ,'מחפש נהג...': 'Finding a driver...'
        ,'הזן את מספר ההזמנה לצפייה בסטטוס': 'Enter the booking number to view its status'
        ,'מספר הזמנה (לדוגמה 1020)': 'Booking number (for example, 1020)'
        ,'טלפון שהוזן בהזמנה': 'Phone number used for the booking'
        ,'חפש הזמנה': 'Search booking'
        ,'דירוג הנהג': 'Driver rating'
        ,'מתוך': 'out of'
        ,'התקשר לנהג': 'Call the driver'
        ,'מאתר נהגים באזורך...': 'Finding drivers nearby...'
        ,'המונית שלי בדרך!': 'My taxi is on its way!'
        ,'הזמנתי מונית ב-TAXIPRO, עקבו אחרי כאן:': 'I booked a taxi with TAXIPRO. Follow the ride here:'
        ,'הקישור הועתק ללוח!': 'Link copied to clipboard!'
        ,'שתף נסיעה': 'Share ride'
        ,'מרכז עזרה': 'Help center'
        ,'מבטל...': 'Cancelling...'
        ,'ביטול הזמנה': 'Cancel booking'
        ,'מחפש': 'Searching'
        ,'בדרך אליך': 'On the way'
        ,'הגיע': 'Arrived'
        ,'מזומן לנהג': 'Cash to driver'
        ,'ביט / פייבוקס': 'Bit / Paybox'
        ,'כרטיס אשראי': 'Credit card'
        ,'אמצעי תשלום לא צוין': 'Payment method not specified'
        ,'דירוג': 'Rating'
        ,'נא לבחור דירוג (לפחות כוכב אחד).': 'Please select a rating (at least one star).'
        ,'קישור חוות הדעת אינו תקין. יש לפתוח את הקישור מהודעת הנסיעה.': 'This rating link is invalid. Open the link from the ride message.'
        ,'שגיאה בשליחת הדירוג.': 'Could not submit the rating.'
        ,'לא ניתן לשלוח את הדירוג כרגע. אפשר לנסות שוב מאוחר יותר.': 'The rating cannot be submitted right now. Please try again later.'
        ,'מגזין TAXIPRO': 'TAXIPRO Magazine'
        ,'מאמרים עמוקים, צרכנות, סקירות טכנולוגיות על התוספות, היתרונות והמחסומים בדרך ליצירת התניידות עירונית חלקה (Mobility).': 'In-depth articles, consumer advice, and technology reviews exploring the benefits and challenges of seamless urban mobility.'
        ,'דק\'': 'min'
        ,'דק\' קריאה': 'min read'
        ,'המאמר לא נמצא': 'Article not found'
        ,'האפליקציה תמצא עבורכם נהג קרוב ותציג מחיר שקוף לפני.': 'The app will look for a nearby driver and show the price in advance.'
        ,'20 המאמרים המובילים לקבלת מוניות בשנת 2026. טיפים לתעריפים, הימנעות מעוקץ, הזמנות בזמן אמת לשדה התעופה ועוד.': 'Articles and tips about taxi services, pricing, airport rides, and more.'
        ,'הזמנת נסיעה, בחירת מועד, בדיקת פרטי מחיר ומעקב אחר סטטוס ההזמנה באמצעות TAXIPRO.': 'Book a ride, choose a time, review the price, and track your booking with TAXIPRO.'
        ,'אפשרויות הנסיעה ב-TAXIPRO': 'Ride options with TAXIPRO'
        ,'הכירו את שלבי הזמנת הנסיעה ב-TAXIPRO: מסלול, מועד, פרטי מחיר, מעקב ופרופיל נוסע.': 'Explore the TAXIPRO ride-booking steps: route, schedule, price details, tracking, and passenger profile.'
        ,'סקירה של אפשרויות הזמנת הנסיעה והמעקב הזמינות לנוסעים.': 'An overview of ride-booking and tracking options available to passengers.'
        ,'שאלות ותשובות נפוצות': 'Frequently asked questions'
        ,'תשובות לשאלות נפוצות על הזמנת נסיעה, פרטי מחיר, תשלום, מעקב ופרופיל נוסע.': 'Answers to common questions about booking, price details, payment, tracking, and the passenger profile.'
        ,'הכירו את חוויית הזמנת הנסיעה של TAXIPRO: הזנת פרטי מסלול, בדיקת פרטי ההזמנה ומעקב אחר הסטטוס.': 'Discover the TAXIPRO booking experience: enter a route, review the booking, and track its status.'
        ,'מערכת דיגיטלית להזמנת נסיעות ולעדכון נוסעים בפרטי ההזמנה.': 'A digital system for booking rides and providing passengers with booking updates.'
        ,'היכן?': 'Where?'
        ,'מונית': 'Taxi'
        ,'אתר אותי': 'Locate me'
        ,'אין תוצאות': 'No results'
        ,'תמריץ עידוד מיוחד': 'Optional driver incentive'
        ,'הקפיצו את הנסיעה לראש התור': 'Move your ride higher in the queue'
        ,'הזמנת מונית': 'Book a taxi'
        ,'מספר טלפון לא תקין': 'Invalid phone number'
        ,'סה״כ': 'Total'
        ,'שגיאה בהתחברות עם גוגל': 'Google sign-in failed'
        ,'תקלה באימות גוגל': 'Google verification failed'
        ,'דירוג נסיעה': 'Rate a ride'
        ,'פרטיות נוסעים': 'Passenger privacy'
        ,'מגזין המוניות': 'Taxi magazine'
        ,'שפת הממשק': 'Interface language'
        ,'ללא': 'None'
    },
    ru: {
        'עמוד לא נמצא': 'Страница не найдена',
        'העמוד שחיפשת אינו קיים או שהוסר.': 'Страница, которую вы ищете, не существует или была удалена.',
        'חזרה לדף הבית': 'На главную',
        'שלום': 'Здравствуйте',
        'נוסע': 'Пассажир',
        'הנסיעות שלך במקום אחד': 'Все ваши поездки в одном месте',
        'נסיעות בחשבון': 'поездок в аккаунте',
        'לאן נוסעים?': 'Куда едем?',
        'ממשיכים להזמנת נסיעה': 'Перейти к заказу поездки',
        'מעקב נסיעה': 'Отслеживание поездки',
        'צפה בהזמנות פעילות': 'Активные заказы',
        'הפרופיל שלי': 'Мой профиль',
        'הגדרות והיסטוריה': 'Настройки и история',
        'TAXIPRO · הדרך הפשוטה להזמין': 'TAXIPRO · простой способ заказать',
        'דברו את כתובת האיסוף': 'Продиктуйте адрес подачи',
        'דברו את כתובת היעד': 'Продиктуйте адрес назначения',
        'אשרו את ההזמנה בקול': 'Подтвердите заказ голосом',
        'לאישור בקול, לחצו ואמרו: אשר הזמנה.': 'Для подтверждения нажмите и произнесите по-ивритски: «אשר הזמנה».',
        'מאזינים...': 'Слушаем...',
        'זיהוי דיבור אינו זמין בדפדפן זה. נסו Chrome או Edge מעודכנים.': 'Распознавание речи недоступно в этом браузере. Попробуйте последнюю версию Chrome или Edge.',
        'הגישה למיקרופון נדחתה. לחצו על סמל המנעול בשורת הכתובת ואפשרו שימוש במיקרופון.': 'Доступ к микрофону запрещён. Нажмите на значок замка в адресной строке и разрешите доступ к микрофону.',
        'לא נמצא מיקרופון זמין. בדקו את החיבור והרשאות הדפדפן.': 'Микрофон не найден. Проверьте подключение и разрешения браузера.',
        'לא זוהו מילים. לחצו על המיקרופון ונסו שוב.': 'Речь не распознана. Нажмите на микрофон и попробуйте ещё раз.',
        'זיהוי הדיבור נכשל. בדקו את החיבור ונסו שוב.': 'Не удалось распознать речь. Проверьте подключение и попробуйте ещё раз.',
        'לא ניתן להפעיל את המיקרופון. בדקו את הרשאות הדפדפן ונסו שוב.': 'Не удалось включить микрофон. Проверьте разрешения браузера и попробуйте ещё раз.',
        'זיהוי דיבור זמין בגרסאות עדכניות של Chrome ו-Edge.': 'Распознавание речи доступно в актуальных версиях Chrome и Edge.',
        'לא זוהתה פקודת אישור. אמרו „אשר הזמנה” כדי לשלוח את ההזמנה.': 'Команда подтверждения не распознана. Чтобы отправить заказ, произнесите по-ивритски «אשר הזמנה».',
        'חסרים פרטים בהזמנה. בדקו את השדות המסומנים לפני האישור.': 'Не все данные заполнены. Проверьте отмеченные поля перед подтверждением.',
        'יש לחשב מחיר לפני שליחת ההזמנה.': 'Перед отправкой заказа рассчитайте стоимость.',
        'השמעת ברכת פתיחה': 'Воспроизвести приветствие',
        'הברכה הושמעה': 'Приветствие воспроизведено',
        'משמיעים ברכה...': 'Воспроизведение приветствия...',
        'ההקראה הקולית אינה נתמכת בדפדפן זה.': 'Этот браузер не поддерживает синтез речи.',
        'לא ניתן להשמיע את הברכה. נסו שוב.': 'Не удалось воспроизвести приветствие. Попробуйте ещё раз.',
        'יודעים לאן? אנחנו נעזור עם הדרך.': 'Знаете, куда ехать? Мы поможем.',
        'מזינים נקודת איסוף ויעד, בודקים את פרטי הנסיעה וממשיכים להזמנה.': 'Укажите место подачи и пункт назначения, проверьте детали поездки и оформите заказ.',
        'איך זה עובד?': 'Как это работает?',
        'ניווט ראשי לנוסע': 'Главная навигация пассажира',
        'ראשי': 'Главная',
        'הזמנה': 'Заказ',
        'פרופיל': 'Профиль',
        'נסיעה בראש שקט': 'Комфортная поездка',
        'הדרך שלך מתחילה כאן': 'Ваш путь начинается здесь',
        'מונית בדרך.': 'Такси уже в пути.',
        'המחיר ברור.': 'Цена понятна.',
        'מזינים איסוף ויעד, בודקים את פרטי הנסיעה וממשיכים להזמנה — בתהליך פשוט וברור.': 'Укажите место подачи и пункт назначения, проверьте детали и оформите заказ — просто и понятно.',
        'פרטי מחיר לפני שליחת ההזמנה': 'Цена до отправки заказа',
        'איסוף ויעד במקום אחד': 'Подача и пункт назначения в одном месте',
        'מעקב ועדכונים על מצב הנסיעה': 'Отслеживание поездки и обновления',
        'המסלול שלך': 'Ваш маршрут',
        'איסוף': 'Подача',
        'הנקודה שלך': 'Ваше местоположение',
        'יעד': 'Пункт назначения',
        'הדרך פתוחה': 'Путь открыт',
        'מתחילים לנסוע': 'Начнём поездку',
        'איך תרצו להמשיך?': 'Как вы хотите продолжить?',
        'התחברו לחשבון קיים או צרו חשבון חדש בכמה צעדים.': 'Войдите в аккаунт или создайте новый за несколько шагов.',
        'התחברות לחשבון': 'Войти в аккаунт',
        'יצירת חשבון חדש': 'Создать аккаунт',
        'בחירת כרטיס': 'Выбрать карточку',
        'השהה החלפה אוטומטית': 'Приостановить автопереключение',
        'המשך החלפה אוטומטית': 'Возобновить автопереключение',
        'הכניסה מאובטחת באמצעות קוד חד־פעמי לוואטסאפ.': 'Вход защищён одноразовым кодом в WhatsApp.',
        'הכניסה מאובטחת באמצעות שליחת הודעה מחשבון הוואטסאפ שלך.': 'Вход подтверждается отправкой сообщения из вашего аккаунта WhatsApp.',
        'המתנה לאימות בוואטסאפ': 'Ожидание подтверждения в WhatsApp',
        'הזינו את מספר הטלפון שלכם ושלחו הודעת אימות מחשבון הוואטסאפ הזה': 'Введите номер телефона и отправьте сообщение для подтверждения из этого аккаунта WhatsApp.',
        'שלחו את ההודעה המוכנה בוואטסאפ. נחזור למסך זה ונשלים את ההתחברות אוטומטית.': 'Отправьте подготовленное сообщение в WhatsApp и вернитесь сюда — вход завершится автоматически.',
        'פתיחת וואטסאפ ושליחת הודעת אימות': 'Открыть WhatsApp и отправить сообщение для подтверждения',
        'התחברות מהירה בוואטסאפ': 'Быстрый вход через WhatsApp',
        'פתיחת הודעת האימות שוב': 'Открыть сообщение для подтверждения снова',
        'ביטול ושינוי מספר טלפון': 'Отменить и изменить номер телефона',
        'יש לאפשר פתיחת חלונות כדי להמשיך לוואטסאפ': 'Разрешите всплывающие окна, чтобы продолжить в WhatsApp.',
        'שגיאה בהתחברות לוואטסאפ': 'Не удалось начать вход через WhatsApp.',
        'לא ניתן להשלים את ההתחברות': 'Не удалось завершить вход.',
        'מספר הטלפון המאומת אינו תקין': 'Подтверждённый номер телефона недействителен.',
        'שגיאה באימות וואטסאפ': 'Не удалось подтвердить номер через WhatsApp.',
        'שאלות נפוצות': 'Частые вопросы',
        'אודות': 'О нас',
        'שירותים': 'Услуги',
        'פרטיות': 'Конфиденциальность',
        'חזרה': 'Назад',
        'TAXIPRO · כניסה מאובטחת': 'TAXIPRO · безопасный вход',
        'בואו נכיר!': 'Давайте знакомиться!',
        'ברוכים השבים!': 'С возвращением!',
        'אימות קוד': 'Подтверждение кода',
        'הזינו את מספר הטלפון להמשך': 'Введите номер телефона, чтобы продолжить',
        'נשלח עבורכם קוד לוואטסאפ:': 'Код отправлен в WhatsApp:',
        'שם מלא': 'Полное имя',
        'מספר טלפון': 'Номер телефона',
        'קוד אימות (6 ספרות)': 'Код подтверждения (6 цифр)',
        'המשך לוואטסאפ': 'Продолжить в WhatsApp',
        'אמת והמשך': 'Подтвердить и продолжить',
        'שינוי מספר טלפון': 'Изменить номер телефона',
        'פרטי נסיעה ברורים': 'Понятные детали поездки',
        'מגדירים נקודת איסוף ויעד, ומוסיפים את הפרטים החשובים לנסיעה.': 'Укажите место подачи и пункт назначения, добавьте важные детали поездки.',
        'מידע לפני שממשיכים': 'Информация перед продолжением',
        'פרטי המחיר שמחושבים להזמנה מוצגים לפני שליחת הבקשה.': 'Расчёт стоимости отображается до отправки заказа.',
        'עדכונים לאורך הדרך': 'Обновления по ходу поездки',
        'לאחר יצירת הזמנה אפשר לעקוב אחר הסטטוס ופרטי הנהג הזמינים.': 'После оформления заказа можно отслеживать статус и доступные данные водителя.',
        'חזרה לעמוד הראשי': 'На главную страницу',
        'TAXIPRO · הדרך שלך': 'TAXIPRO · ваш путь',
        'נסיעה מתחילה': 'Поездка начинается',
        'בתכנון ברור.': 'с понятным планом.',
        'TAXIPRO מרכזת את פרטי ההזמנה, המידע על הנסיעה והעדכונים הזמינים — כדי שיהיה קל להבין מה השלב הבא.': 'TAXIPRO объединяет детали заказа, информацию о поездке и доступные обновления, чтобы вы знали, что делать дальше.',
        'עקרונות השירות': 'Как устроен сервис',
        'מוכנים לתכנן את הנסיעה?': 'Готовы спланировать поездку?',
        'אפשר להתחיל בהזמנה או להכיר את האפשרויות לנוסעים.': 'Можно оформить заказ или узнать о возможностях для пассажиров.',
        'להזמנת נסיעה': 'Заказать поездку',
        'לשירותים': 'К услугам',
        'הזמנת נסיעה': 'Заказ поездки',
        'מזינים את כתובת האיסוף והיעד, מוסיפים פרטים רלוונטיים וממשיכים בתהליך ההזמנה.': 'Укажите адрес подачи и пункт назначения, добавьте нужные сведения и продолжите оформление.',
        'תכנון מועד': 'Планирование времени',
        'בוחרים תאריך ושעה לנסיעה ומעדכנים את פרטי הנוסעים והמטען.': 'Выберите дату и время поездки, укажите пассажиров и багаж.',
        'בדיקת פרטי המחיר': 'Проверка стоимости',
        'צופים בפרטי המחיר שמחושבים למסלול לפני שליחת בקשת הנסיעה.': 'Проверьте расчёт стоимости маршрута перед отправкой заказа.',
        'מעקב והיסטוריה': 'Отслеживание и история',
        'עוקבים אחר סטטוס הזמנה פעילה ובודקים את היסטוריית הנסיעות בחשבון.': 'Отслеживайте активный заказ и просматривайте историю поездок в аккаунте.',
        'שירותי נוסעים · TAXIPRO': 'Сервис для пассажиров · TAXIPRO',
        'השירותים שלנו': 'Наши услуги',
        'הדרך שלך, צעד אחר צעד.': 'Ваш путь, шаг за шагом.',
        'כל מה שצריך כדי לתכנן נסיעה, לשלוח הזמנה ולעקוב אחר הפרטים — בממשק אחד.': 'Всё для планирования поездки, оформления заказа и отслеживания деталей — в одном интерфейсе.',
        'אפשרויות הנסיעה': 'Варианты поездки',
        'מתחילים בהזמנה?': 'Готовы оформить заказ?',
        'הזינו את פרטי המסלול כדי לראות את השלבים הבאים.': 'Введите маршрут, чтобы перейти к следующим шагам.',
        'מגדירים מסלול': 'Укажите маршрут',
        'מזינים נקודת איסוף ויעד, ויכולים להוסיף כתובות מדויקות והערות לנהג.': 'Укажите место подачи и пункт назначения; при необходимости добавьте точные адреса и примечания водителю.',
        'בוחרים מועד': 'Выберите время',
        'מציינים תאריך ושעה ומעדכנים את מספר הנוסעים ופרטי המטען.': 'Укажите дату, время, количество пассажиров и багаж.',
        'בודקים מחיר': 'Проверьте стоимость',
        'רואים את פרטי המחיר שמחושבים למסלול לפני שליחת בקשת הנסיעה.': 'Посмотрите расчёт стоимости до отправки заказа.',
        'עוקבים אחרי ההזמנה': 'Отслеживайте заказ',
        'לאחר יצירת הזמנה אפשר לראות את הסטטוס ואת פרטי הנהג הזמינים.': 'После оформления можно посмотреть статус заказа и доступные сведения о водителе.',
        'חוזרים לפרטים': 'Вернитесь к деталям',
        'בפרופיל הנוסע אפשר לעיין בהיסטוריית הנסיעות ובהתראות שנשמרו בחשבון.': 'В профиле пассажира доступны история поездок и сохранённые уведомления.',
        'מנהלים פרופיל': 'Управляйте профилем',
        'פרטי החשבון והעדפות הנוסע מרוכזים באזור אישי אחד.': 'Данные аккаунта и настройки пассажира собраны в одном разделе.',
        'TAXIPRO · מידע לנוסעים': 'TAXIPRO · информация для пассажиров',
        'כל פרטי הנסיעה.': 'Все детали поездки.',
        'במקום אחד.': 'В одном месте.',
        'מהזנת המסלול ועד עדכוני ההזמנה — כך נראים השלבים והכלים הזמינים לנוסעי TAXIPRO.': 'От ввода маршрута до обновлений заказа — этапы и инструменты для пассажиров TAXIPRO.',
        'האפשרויות והפרטים שיוצגו עשויים להשתנות בהתאם למסלול ולמצב ההזמנה.': 'Доступные варианты и сведения могут зависеть от маршрута и статуса заказа.',
        'רוצים להתחיל לתכנן?': 'Начнём планировать?',
        'מלאו את פרטי המסלול כדי לראות את השלבים הבאים.': 'Введите маршрут, чтобы увидеть следующие шаги.',
        'איך נוכל לעזור? 🤔': 'Чем мы можем помочь? 🤔',
        'תשובות קצרות לשאלות על הזמנה, תשלום, מעקב ופרטי החשבון.': 'Краткие ответы о заказе, оплате, отслеживании и аккаунте.',
        'רוצים להמשיך להזמנה?': 'Хотите продолжить оформление?',
        'אפשר לחזור לעמוד הראשי ולהמשיך להזמנה או להתחבר לחשבון הנוסע.': 'Вернитесь на главную, чтобы оформить поездку или войти в аккаунт пассажира.',
        'פתיחת האפליקציה': 'Открыть приложение',
        'טוען...': 'Загрузка...',
        'טוען נתונים...': 'Загрузка данных...',
        'לא ניתן לטעון את היסטוריית הנסיעות כרגע.': 'Не удалось загрузить историю поездок.',
        'הזמן מונית': 'Заказать такси',
        'שלום, אורח': 'Здравствуйте, гость',
        'התחבר כדי לשמור נסיעות ולצבור הטבות': 'Войдите, чтобы сохранять поездки и пользоваться функциями аккаунта',
        'אין התראות חדשות': 'Нет новых уведомлений',
        'היסטוריית נסיעות': 'История поездок',
        'אין היסטוריית נסיעות': 'История поездок пуста',
        'נסיעות שהושלמו': 'Завершённые поездки',
        'הוצאות בנסיעות שהושלמו': 'Расходы на завершённые поездки',
        'נסיעות אחרונות': 'Последние поездки',
        'אין נסיעות עדיין': 'Поездок пока нет',
        'הזמן את הנסיעה הראשונה שלך ←': 'Закажите первую поездку →',
        'הכל': 'Все',
        'סקירה': 'Обзор',
        'נסיעות': 'Поездки',
        'התראות': 'Уведомления',
        'הגדרות': 'Настройки',
        'התנתק': 'Выйти',
        'ערוך פרטים': 'Изменить данные',
        'שמור שינויים': 'Сохранить изменения',
        'ביטול': 'Отмена',
        'לא נמצאו הזמנות': 'Заказы не найдены',
        'ממתין': 'Ожидание',
        'מחפש נהג': 'Ищем водителя',
        'נהג שובץ': 'Водитель назначен',
        'בנסיעה': 'В поездке',
        'הושלם': 'Завершено',
        'בוטל': 'Отменено',
        'קישור שגוי': 'Неверная ссылка',
        'מזהה ההזמנה חסר. לא ניתן לדרג נסיעה ללא קישור תקין.': 'Не указан номер заказа. Для оценки поездки нужна действительная ссылка.',
        'תודה!': 'Спасибо!',
        'המשוב שלך עוזר לנו להשתפר ולהציע שירות טוב יותר.': 'Ваш отзыв помогает нам улучшать сервис.',
        'דרג את הנסיעה': 'Оцените поездку',
        'איך הייתה הנסיעה?': 'Как прошла поездка?',
        'גרוע': 'Плохо',
        'לא טוב': 'Не очень',
        'בסדר': 'Нормально',
        'טוב': 'Хорошо',
        'מצוין!': 'Отлично!',
        'הערות נוספות (אופציונלי)': 'Комментарий (необязательно)',
        'ספר לנו עוד על החוויה שלך...': 'Расскажите о впечатлениях...',
        'שולח...': 'Отправка...',
        'שלח דירוג': 'Отправить оценку',
        'דלג בינתיים': 'Пропустить',
        'חזרה למגזין': 'Назад к блогу',
        'שתף מאמר': 'Поделиться статьёй',
        'נכתב על ידי': 'Автор',
        'צריכים נסיעה? אל תתבססו על שמועות.': 'Нужна поездка? Проверьте детали сами.',
        'הזמן עכשיו': 'Заказать сейчас',
        'מגזין המוניות של ישראל 🚕': 'Такси-журнал Израиля 🚕',
        'חזרה למגזין המוניות': 'Назад к журналу о такси'
    },
    fr: {
        'עמוד לא נמצא': 'Page introuvable',
        'העמוד שחיפשת אינו קיים או שהוסר.': 'La page recherchée n’existe pas ou a été supprimée.',
        'חזרה לדף הבית': 'Retour à l’accueil',
        'שלום': 'Bonjour',
        'נוסע': 'Passager',
        'הנסיעות שלך במקום אחד': 'Toutes vos courses au même endroit',
        'נסיעות בחשבון': 'courses dans votre compte',
        'לאן נוסעים?': 'Où allez-vous ?',
        'ממשיכים להזמנת נסיעה': 'Continuer la réservation',
        'מעקב נסיעה': 'Suivre une course',
        'צפה בהזמנות פעילות': 'Voir les courses en cours',
        'הפרופיל שלי': 'Mon profil',
        'הגדרות והיסטוריה': 'Paramètres et historique',
        'TAXIPRO · הדרך הפשוטה להזמין': 'TAXIPRO · réserver simplement',
        'דברו את כתובת האיסוף': 'Dicter l’adresse de départ',
        'דברו את כתובת היעד': 'Dicter l’adresse de destination',
        'אשרו את ההזמנה בקול': 'Confirmer la réservation à la voix',
        'לאישור בקול, לחצו ואמרו: אשר הזמנה.': 'Pour confirmer, appuyez et dites en hébreu : « אשר הזמנה ».',
        'מאזינים...': 'Écoute en cours...',
        'זיהוי דיבור אינו זמין בדפדפן זה. נסו Chrome או Edge מעודכנים.': 'La reconnaissance vocale est indisponible dans ce navigateur. Essayez la dernière version de Chrome ou Edge.',
        'הגישה למיקרופון נדחתה. לחצו על סמל המנעול בשורת הכתובת ואפשרו שימוש במיקרופון.': 'L’accès au microphone a été refusé. Cliquez sur le cadenas dans la barre d’adresse et autorisez le microphone.',
        'לא נמצא מיקרופון זמין. בדקו את החיבור והרשאות הדפדפן.': 'Aucun microphone détecté. Vérifiez la connexion et les autorisations du navigateur.',
        'לא זוהו מילים. לחצו על המיקרופון ונסו שוב.': 'Aucune parole détectée. Appuyez sur le microphone et réessayez.',
        'זיהוי הדיבור נכשל. בדקו את החיבור ונסו שוב.': 'La reconnaissance vocale a échoué. Vérifiez la connexion et réessayez.',
        'לא ניתן להפעיל את המיקרופון. בדקו את הרשאות הדפדפן ונסו שוב.': 'Impossible de démarrer le microphone. Vérifiez les autorisations du navigateur et réessayez.',
        'זיהוי דיבור זמין בגרסאות עדכניות של Chrome ו-Edge.': 'La reconnaissance vocale est disponible dans les versions récentes de Chrome et Edge.',
        'לא זוהתה פקודת אישור. אמרו „אשר הזמנה” כדי לשלוח את ההזמנה.': 'Commande de confirmation non reconnue. Dites « אשר הזמנה » en hébreu pour envoyer la réservation.',
        'חסרים פרטים בהזמנה. בדקו את השדות המסומנים לפני האישור.': 'Il manque des informations. Vérifiez les champs signalés avant de confirmer.',
        'יש לחשב מחיר לפני שליחת ההזמנה.': 'Calculez le prix avant d’envoyer la réservation.',
        'השמעת ברכת פתיחה': 'Écouter le message de bienvenue',
        'הברכה הושמעה': 'Message de bienvenue écouté',
        'משמיעים ברכה...': 'Lecture du message de bienvenue...',
        'ההקראה הקולית אינה נתמכת בדפדפן זה.': 'La synthèse vocale n’est pas prise en charge par ce navigateur.',
        'לא ניתן להשמיע את הברכה. נסו שוב.': 'Impossible de lire le message de bienvenue. Réessayez.',
        'יודעים לאן? אנחנו נעזור עם הדרך.': 'Vous savez où aller ? Nous vous accompagnons.',
        'מזינים נקודת איסוף ויעד, בודקים את פרטי הנסיעה וממשיכים להזמנה.': 'Indiquez le départ et la destination, vérifiez les détails, puis poursuivez la réservation.',
        'איך זה עובד?': 'Comment ça marche ?',
        'ניווט ראשי לנוסע': 'Navigation principale',
        'ראשי': 'Accueil',
        'הזמנה': 'Réservation',
        'פרופיל': 'Profil',
        'נסיעה בראש שקט': 'Voyagez sereinement',
        'הדרך שלך מתחילה כאן': 'Votre trajet commence ici',
        'מונית בדרך.': 'Votre taxi arrive.',
        'המחיר ברור.': 'Le prix est clair.',
        'מזינים איסוף ויעד, בודקים את פרטי הנסיעה וממשיכים להזמנה — בתהליך פשוט וברור.': 'Indiquez le départ et la destination, vérifiez les détails et réservez en toute simplicité.',
        'פרטי מחיר לפני שליחת ההזמנה': 'Détails du prix avant l’envoi',
        'איסוף ויעד במקום אחד': 'Départ et destination au même endroit',
        'מעקב ועדכונים על מצב הנסיעה': 'Suivi et mises à jour du trajet',
        'המסלול שלך': 'Votre itinéraire',
        'איסוף': 'Départ',
        'הנקודה שלך': 'Votre emplacement',
        'יעד': 'Destination',
        'הדרך פתוחה': 'À vous de choisir',
        'מתחילים לנסוע': 'Prêt à partir',
        'איך תרצו להמשיך?': 'Comment souhaitez-vous continuer ?',
        'התחברו לחשבון קיים או צרו חשבון חדש בכמה צעדים.': 'Connectez-vous ou créez un compte en quelques étapes.',
        'התחברות לחשבון': 'Se connecter',
        'יצירת חשבון חדש': 'Créer un compte',
        'בחירת כרטיס': 'Choisir une diapositive',
        'השהה החלפה אוטומטית': 'Mettre en pause le défilement',
        'המשך החלפה אוטומטית': 'Reprendre le défilement',
        'הכניסה מאובטחת באמצעות קוד חד־פעמי לוואטסאפ.': 'La connexion est sécurisée par un code à usage unique envoyé sur WhatsApp.',
        'הכניסה מאובטחת באמצעות שליחת הודעה מחשבון הוואטסאפ שלך.': 'La connexion est vérifiée lorsque vous envoyez un message depuis votre compte WhatsApp.',
        'המתנה לאימות בוואטסאפ': 'En attente de vérification WhatsApp',
        'הזינו את מספר הטלפון שלכם ושלחו הודעת אימות מחשבון הוואטסאפ הזה': 'Saisissez votre numéro, puis envoyez le message de vérification depuis ce compte WhatsApp.',
        'שלחו את ההודעה המוכנה בוואטסאפ. נחזור למסך זה ונשלים את ההתחברות אוטומטית.': 'Envoyez le message préparé dans WhatsApp, puis revenez ici : la connexion se terminera automatiquement.',
        'פתיחת וואטסאפ ושליחת הודעת אימות': 'Ouvrir WhatsApp et envoyer le message de vérification',
        'התחברות מהירה בוואטסאפ': 'Connexion rapide avec WhatsApp',
        'פתיחת הודעת האימות שוב': 'Rouvrir le message de vérification',
        'ביטול ושינוי מספר טלפון': 'Annuler et modifier le numéro de téléphone',
        'יש לאפשר פתיחת חלונות כדי להמשיך לוואטסאפ': 'Autorisez les fenêtres contextuelles pour continuer vers WhatsApp.',
        'שגיאה בהתחברות לוואטסאפ': 'Impossible de démarrer la connexion WhatsApp.',
        'לא ניתן להשלים את ההתחברות': 'Impossible de terminer la connexion.',
        'מספר הטלפון המאומת אינו תקין': 'Le numéro de téléphone vérifié est invalide.',
        'שגיאה באימות וואטסאפ': 'La vérification WhatsApp a échoué.',
        'שאלות נפוצות': 'Questions fréquentes',
        'אודות': 'À propos',
        'שירותים': 'Services',
        'פרטיות': 'Confidentialité',
        'חזרה': 'Retour',
        'TAXIPRO · כניסה מאובטחת': 'TAXIPRO · Connexion sécurisée',
        'בואו נכיר!': 'Faisons connaissance !',
        'ברוכים השבים!': 'Bon retour !',
        'אימות קוד': 'Vérification du code',
        'הזינו את מספר הטלפון להמשך': 'Saisissez votre numéro de téléphone pour continuer',
        'נשלח עבורכם קוד לוואטסאפ:': 'Un code a été envoyé sur WhatsApp :',
        'שם מלא': 'Nom complet',
        'מספר טלפון': 'Numéro de téléphone',
        'קוד אימות (6 ספרות)': 'Code de vérification (6 chiffres)',
        'המשך לוואטסאפ': 'Continuer sur WhatsApp',
        'אמת והמשך': 'Vérifier et continuer',
        'שינוי מספר טלפון': 'Modifier le numéro de téléphone',
        'פרטי נסיעה ברורים': 'Des détails clairs',
        'מגדירים נקודת איסוף ויעד, ומוסיפים את הפרטים החשובים לנסיעה.': 'Indiquez le départ et la destination, puis ajoutez les informations utiles.',
        'מידע לפני שממשיכים': 'Les informations avant de continuer',
        'פרטי המחיר שמחושבים להזמנה מוצגים לפני שליחת הבקשה.': 'Le prix calculé est affiché avant l’envoi de la demande.',
        'עדכונים לאורך הדרך': 'Des nouvelles en chemin',
        'לאחר יצירת הזמנה אפשר לעקוב אחר הסטטוס ופרטי הנהג הזמינים.': 'Après la réservation, suivez le statut et consultez les informations disponibles sur le chauffeur.',
        'חזרה לעמוד הראשי': 'Retour à la page d’accueil',
        'TAXIPRO · הדרך שלך': 'TAXIPRO · Votre trajet',
        'נסיעה מתחילה': 'Un trajet commence',
        'בתכנון ברור.': 'par un plan clair.',
        'TAXIPRO מרכזת את פרטי ההזמנה, המידע על הנסיעה והעדכונים הזמינים — כדי שיהיה קל להבין מה השלב הבא.': 'TAXIPRO rassemble les détails de réservation, les informations du trajet et les mises à jour disponibles pour vous guider.',
        'עקרונות השירות': 'Présentation du service',
        'מוכנים לתכנן את הנסיעה?': 'Prêt à planifier votre trajet ?',
        'אפשר להתחיל בהזמנה או להכיר את האפשרויות לנוסעים.': 'Commencez une réservation ou découvrez les options pour les passagers.',
        'להזמנת נסיעה': 'Réserver un trajet',
        'לשירותים': 'Découvrir les services',
        'הזמנת נסיעה': 'Réservation',
        'מזינים את כתובת האיסוף והיעד, מוסיפים פרטים רלוונטיים וממשיכים בתהליך ההזמנה.': 'Saisissez les adresses de départ et de destination, ajoutez les informations utiles et poursuivez la réservation.',
        'תכנון מועד': 'Choisir un horaire',
        'בוחרים תאריך ושעה לנסיעה ומעדכנים את פרטי הנוסעים והמטען.': 'Choisissez la date et l’heure, puis indiquez les passagers et les bagages.',
        'בדיקת פרטי המחיר': 'Consulter le prix',
        'צופים בפרטי המחיר שמחושבים למסלול לפני שליחת בקשת הנסיעה.': 'Consultez le prix calculé pour l’itinéraire avant d’envoyer la demande.',
        'מעקב והיסטוריה': 'Suivi et historique',
        'עוקבים אחר סטטוס הזמנה פעילה ובודקים את היסטוריית הנסיעות בחשבון.': 'Suivez une réservation en cours et consultez l’historique de votre compte.',
        'שירותי נוסעים · TAXIPRO': 'Services passagers · TAXIPRO',
        'השירותים שלנו': 'Nos services',
        'הדרך שלך, צעד אחר צעד.': 'Votre trajet, étape par étape.',
        'כל מה שצריך כדי לתכנן נסיעה, לשלוח הזמנה ולעקוב אחר הפרטים — בממשק אחד.': 'Tout pour planifier un trajet, envoyer une demande et suivre les détails, dans une seule interface.',
        'אפשרויות הנסיעה': 'Options de trajet',
        'מתחילים בהזמנה?': 'Prêt à réserver ?',
        'הזינו את פרטי המסלול כדי לראות את השלבים הבאים.': 'Saisissez votre itinéraire pour découvrir les étapes suivantes.',
        'מגדירים מסלול': 'Définir l’itinéraire',
        'מזינים נקודת איסוף ויעד, ויכולים להוסיף כתובות מדויקות והערות לנהג.': 'Indiquez le départ et la destination, avec des adresses précises et des notes pour le chauffeur si nécessaire.',
        'בוחרים מועד': 'Choisir un horaire',
        'מציינים תאריך ושעה ומעדכנים את מספר הנוסעים ופרטי המטען.': 'Choisissez la date et l’heure, puis renseignez les passagers et les bagages.',
        'בודקים מחיר': 'Vérifier le prix',
        'רואים את פרטי המחיר שמחושבים למסלול לפני שליחת בקשת הנסיעה.': 'Consultez le prix calculé avant d’envoyer la demande.',
        'עוקבים אחרי ההזמנה': 'Suivre la réservation',
        'לאחר יצירת הזמנה אפשר לראות את הסטטוס ואת פרטי הנהג הזמינים.': 'Après la réservation, consultez le statut et les informations disponibles sur le chauffeur.',
        'חוזרים לפרטים': 'Retrouver les informations',
        'בפרופיל הנוסע אפשר לעיין בהיסטוריית הנסיעות ובהתראות שנשמרו בחשבון.': 'Consultez l’historique des trajets et les notifications enregistrées dans votre profil.',
        'מנהלים פרופיל': 'Gérer le profil',
        'פרטי החשבון והעדפות הנוסע מרוכזים באזור אישי אחד.': 'Les informations de compte et préférences sont réunies dans un espace personnel.',
        'TAXIPRO · מידע לנוסעים': 'TAXIPRO · Informations passagers',
        'כל פרטי הנסיעה.': 'Tous les détails du trajet.',
        'במקום אחד.': 'Au même endroit.',
        'מהזנת המסלול ועד עדכוני ההזמנה — כך נראים השלבים והכלים הזמינים לנוסעי TAXIPRO.': 'De l’itinéraire aux mises à jour de la réservation : découvrez les étapes et outils proposés aux passagers TAXIPRO.',
        'האפשרויות והפרטים שיוצגו עשויים להשתנות בהתאם למסלול ולמצב ההזמנה.': 'Les options et informations affichées peuvent varier selon l’itinéraire et le statut de la réservation.',
        'רוצים להתחיל לתכנן?': 'On commence à planifier ?',
        'מלאו את פרטי המסלול כדי לראות את השלבים הבאים.': 'Saisissez votre itinéraire pour voir les prochaines étapes.',
        'איך נוכל לעזור? 🤔': 'Comment pouvons-nous vous aider ? 🤔',
        'תשובות קצרות לשאלות על הזמנה, תשלום, מעקב ופרטי החשבון.': 'Des réponses rapides sur les réservations, le paiement, le suivi et le compte.',
        'רוצים להמשיך להזמנה?': 'Vous souhaitez poursuivre la réservation ?',
        'אפשר לחזור לעמוד הראשי ולהמשיך להזמנה או להתחבר לחשבון הנוסע.': 'Retournez à l’accueil pour réserver ou vous connecter à votre compte passager.',
        'פתיחת האפליקציה': 'Ouvrir l’application',
        'טוען...': 'Chargement...',
        'טוען נתונים...': 'Chargement des données...',
        'לא ניתן לטעון את היסטוריית הנסיעות כרגע.': 'L’historique des trajets est momentanément indisponible.',
        'הזמן מונית': 'Réserver un taxi',
        'שלום, אורח': 'Bonjour, invité',
        'התחבר כדי לשמור נסיעות ולצבור הטבות': 'Connectez-vous pour enregistrer vos trajets et accéder aux fonctions du compte',
        'אין התראות חדשות': 'Aucune nouvelle notification',
        'היסטוריית נסיעות': 'Historique des trajets',
        'אין היסטוריית נסיעות': 'Aucun historique de trajet',
        'נסיעות שהושלמו': 'Trajets terminés',
        'הוצאות בנסיעות שהושלמו': 'Dépenses des trajets terminés',
        'נסיעות אחרונות': 'Trajets récents',
        'אין נסיעות עדיין': 'Aucun trajet pour le moment',
        'הזמן את הנסיעה הראשונה שלך ←': 'Réservez votre premier trajet →',
        'הכל': 'Tout',
        'סקירה': 'Aperçu',
        'נסיעות': 'Trajets',
        'התראות': 'Notifications',
        'הגדרות': 'Paramètres',
        'התנתק': 'Se déconnecter',
        'ערוך פרטים': 'Modifier les informations',
        'שמור שינויים': 'Enregistrer',
        'ביטול': 'Annuler',
        'לא נמצאו הזמנות': 'Aucune réservation trouvée',
        'ממתין': 'En attente',
        'מחפש נהג': 'Recherche d’un chauffeur',
        'נהג שובץ': 'Chauffeur attribué',
        'בנסיעה': 'En cours',
        'הושלם': 'Terminé',
        'בוטל': 'Annulé',
        'קישור שגוי': 'Lien invalide',
        'מזהה ההזמנה חסר. לא ניתן לדרג נסיעה ללא קישור תקין.': 'Le numéro de réservation est manquant. Un lien valide est nécessaire pour noter le trajet.',
        'תודה!': 'Merci !',
        'המשוב שלך עוזר לנו להשתפר ולהציע שירות טוב יותר.': 'Votre avis nous aide à améliorer notre service.',
        'דרג את הנסיעה': 'Évaluer le trajet',
        'איך הייתה הנסיעה?': 'Comment s’est passé votre trajet ?',
        'גרוע': 'Mauvais',
        'לא טוב': 'Pas terrible',
        'בסדר': 'Correct',
        'טוב': 'Bien',
        'מצוין!': 'Excellent !',
        'הערות נוספות (אופציונלי)': 'Commentaire (facultatif)',
        'ספר לנו עוד על החוויה שלך...': 'Parlez-nous de votre expérience...',
        'שולח...': 'Envoi...',
        'שלח דירוג': 'Envoyer la note',
        'דלג בינתיים': 'Ignorer pour le moment',
        'חזרה למגזין': 'Retour au magazine',
        'שתף מאמר': 'Partager l’article',
        'נכתב על ידי': 'Écrit par',
        'צריכים נסיעה? אל תתבססו על שמועות.': 'Besoin d’un trajet ? Vérifiez les détails par vous-même.',
        'הזמן עכשיו': 'Réserver maintenant',
        'מגזין המוניות של ישראל 🚕': 'Magazine du taxi en Israël 🚕',
        'חזרה למגזין המוניות': 'Retour au magazine du taxi'
    },
    am: {
        'עמוד לא נמצא': 'ገጹ አልተገኘም',
        'העמוד שחיפשת אינו קיים או שהוסר.': 'የፈለጉት ገጽ የለም ወይም ተወግዷል።',
        'חזרה לדף הבית': 'ወደ መነሻ ገጽ',
        'שלום': 'ሰላም',
        'נוסע': 'ተሳፋሪ',
        'הנסיעות שלך במקום אחד': 'ጉዞዎችዎ በአንድ ቦታ',
        'נסיעות בחשבון': 'በመለያዎ ውስጥ ጉዞዎች',
        'לאן נוסעים?': 'ወዴት እንሂድ?',
        'ממשיכים להזמנת נסיעה': 'ጉዞ ለማስያዝ ይቀጥሉ',
        'מעקב נסיעה': 'ጉዞን ይከታተሉ',
        'צפה בהזמנות פעילות': 'ንቁ ትዕዛዞችን ይመልከቱ',
        'הפרופיל שלי': 'የእኔ መገለጫ',
        'הגדרות והיסטוריה': 'ቅንብሮች እና ታሪክ',
        'TAXIPRO · הדרך הפשוטה להזמין': 'TAXIPRO · ቀላል የማስያዣ መንገድ',
        'דברו את כתובת האיסוף': 'የመነሻ አድራሻውን ይናገሩ',
        'דברו את כתובת היעד': 'የመድረሻ አድራሻውን ይናገሩ',
        'אשרו את ההזמנה בקול': 'ትዕዛዙን በድምፅ ያረጋግጡ',
        'לאישור בקול, לחצו ואמרו: אשר הזמנה.': 'ለማረጋገጥ ይጫኑና በዕብራይስጥ «אשר הזמנה» ይበሉ።',
        'מאזינים...': 'በማዳመጥ ላይ...',
        'זיהוי דיבור אינו זמין בדפדפן זה. נסו Chrome או Edge מעודכנים.': 'በዚህ አሳሽ የንግግር ማወቂያ አይገኝም። የቅርብ ጊዜውን Chrome ወይም Edge ይሞክሩ።',
        'הגישה למיקרופון נדחתה. לחצו על סמל המנעול בשורת הכתובת ואפשרו שימוש במיקרופון.': 'የማይክሮፎን ፈቃድ ተከልክሏል። በአድራሻ አሞሌው ያለውን የመቆለፊያ ምልክት ጠቅ አድርገው ፈቃድ ይስጡ።',
        'לא נמצא מיקרופון זמין. בדקו את החיבור והרשאות הדפדפן.': 'ማይክሮፎን አልተገኘም። ግንኙነቱንና የአሳሹን ፈቃዶች ይፈትሹ።',
        'לא זוהו מילים. לחצו על המיקרופון ונסו שוב.': 'ንግግር አልተለየም። ማይክሮፎኑን ተጭነው እንደገና ይሞክሩ።',
        'זיהוי הדיבור נכשל. בדקו את החיבור ונסו שוב.': 'ንግግርን ማወቅ አልተሳካም። ግንኙነቱን ይፈትሹና እንደገና ይሞክሩ።',
        'לא ניתן להפעיל את המיקרופון. בדקו את הרשאות הדפדפן ונסו שוב.': 'ማይክሮፎኑን ማስጀመር አልተቻለም። የአሳሽ ፈቃዶችን ይፈትሹና እንደገና ይሞክሩ።',
        'זיהוי דיבור זמין בגרסאות עדכניות של Chrome ו-Edge.': 'የንግግር ማወቂያ በዘመናዊ Chrome እና Edge ላይ ይገኛል።',
        'לא זוהתה פקודת אישור. אמרו „אשר הזמנה” כדי לשלוח את ההזמנה.': 'የማረጋገጫ ትእዛዙ አልተለየም። ትዕዛዙን ለመላክ በዕብራይስጥ «אשר הזמנה» ይበሉ።',
        'חסרים פרטים בהזמנה. בדקו את השדות המסומנים לפני האישור.': 'አንዳንድ የትዕዛዝ ዝርዝሮች ጎድለዋል። ከማረጋገጥዎ በፊት ምልክት የተደረገባቸውን መስኮች ይፈትሹ።',
        'יש לחשב מחיר לפני שליחת ההזמנה.': 'ትዕዛዙን ከመላክዎ በፊት ዋጋውን ያስሉ።',
        'השמעת ברכת פתיחה': 'የመስተንግዶ ሰላምታውን ያጫውቱ',
        'הברכה הושמעה': 'ሰላምታው ተጫውቷል',
        'משמיעים ברכה...': 'ሰላምታው በማጫወት ላይ...',
        'ההקראה הקולית אינה נתמכת בדפדפן זה.': 'ይህ አሳሽ የድምፅ ማመንጫን አይደግፍም።',
        'לא ניתן להשמיע את הברכה. נסו שוב.': 'ሰላምታውን ማጫወት አልተቻለም። እንደገና ይሞክሩ።',
        'יודעים לאן? אנחנו נעזור עם הדרך.': 'ወዴት እንደሚሄዱ ያውቃሉ? እንረዳዎታለን።',
        'מזינים נקודת איסוף ויעד, בודקים את פרטי הנסיעה וממשיכים להזמנה.': 'የመነሻ እና መድረሻ ቦታ ያስገቡ፣ የጉዞ ዝርዝሮችን ይመልከቱ እና ወደ ማስያዣው ይቀጥሉ።',
        'איך זה עובד?': 'እንዴት ይሰራል?',
        'ניווט ראשי לנוסע': 'ዋና የተሳፋሪ አሰሳ',
        'ראשי': 'መነሻ',
        'הזמנה': 'ማስያዣ',
        'פרופיל': 'መገለጫ',
        'נסיעה בראש שקט': 'በሰላም ይጓዙ',
        'הדרך שלך מתחילה כאן': 'ጉዞዎ እዚህ ይጀምራል',
        'מונית בדרך.': 'ታክሲው በመንገድ ላይ ነው።',
        'המחיר ברור.': 'ዋጋው ግልጽ ነው።',
        'מזינים איסוף ויעד, בודקים את פרטי הנסיעה וממשיכים להזמנה — בתהליך פשוט וברור.': 'መነሻና መድረሻ ያስገቡ፣ የጉዞ ዝርዝሮችን ይመልከቱ እና በቀላል ሂደት ያስይዙ።',
        'פרטי מחיר לפני שליחת ההזמנה': 'ትዕዛዙን ከመላክዎ በፊት የዋጋ ዝርዝሮች',
        'איסוף ויעד במקום אחד': 'መነሻና መድረሻ በአንድ ቦታ',
        'מעקב ועדכונים על מצב הנסיעה': 'የጉዞ ክትትል እና የሁኔታ ዝማኔዎች',
        'המסלול שלך': 'የእርስዎ መንገድ',
        'איסוף': 'መነሻ',
        'הנקודה שלך': 'የእርስዎ ቦታ',
        'יעד': 'መድረሻ',
        'הדרך פתוחה': 'መንገዱ ክፍት ነው',
        'מתחילים לנסוע': 'ጉዞውን እንጀምር',
        'איך תרצו להמשיך?': 'እንዴት መቀጠል ይፈልጋሉ?',
        'התחברו לחשבון קיים או צרו חשבון חדש בכמה צעדים.': 'ወደ መለያዎ ይግቡ ወይም በጥቂት ደረጃዎች አዲስ ይፍጠሩ።',
        'התחברות לחשבון': 'ወደ መለያ ግባ',
        'יצירת חשבון חדש': 'አዲስ መለያ ፍጠር',
        'בחירת כרטיס': 'ስላይድ ይምረጡ',
        'השהה החלפה אוטומטית': 'ራስ-ሰር መቀያየሩን አቁም',
        'המשך החלפה אוטומטית': 'ራስ-ሰር መቀያየሩን ቀጥል',
        'הכניסה מאובטחת באמצעות קוד חד־פעמי לוואטסאפ.': 'መግቢያው በዋትስአፕ በሚላክ አንድ ጊዜ ብቻ በሚሰራ ኮድ ደህንነቱ የተጠበቀ ነው።',
        'הכניסה מאובטחת באמצעות שליחת הודעה מחשבון הוואטסאפ שלך.': 'ከዋትስአፕ መለያዎ መልእክት በመላክ መግቢያው ይረጋገጣል።',
        'המתנה לאימות בוואטסאפ': 'በዋትስአፕ ማረጋገጫ በመጠበቅ ላይ',
        'הזינו את מספר הטלפון שלכם ושלחו הודעת אימות מחשבון הוואטסאפ הזה': 'የስልክ ቁጥርዎን ያስገቡና ከዚህ የዋትስአፕ መለያ የማረጋገጫ መልእክት ይላኩ።',
        'שלחו את ההודעה המוכנה בוואטסאפ. נחזור למסך זה ונשלים את ההתחברות אוטומטית.': 'በዋትስአፕ የተዘጋጀውን መልእክት ይላኩና ወደዚህ ይመለሱ፤ መግቢያው በራስ-ሰር ይጠናቀቃል።',
        'פתיחת וואטסאפ ושליחת הודעת אימות': 'ዋትስአፕን ክፈትና የማረጋገጫ መልእክቱን ላክ',
        'התחברות מהירה בוואטסאפ': 'በዋትስአፕ ፈጣን መግቢያ',
        'פתיחת הודעת האימות שוב': 'የማረጋገጫ መልእክቱን እንደገና ክፈት',
        'ביטול ושינוי מספר טלפון': 'ሰርዝና የስልክ ቁጥር ቀይር',
        'יש לאפשר פתיחת חלונות כדי להמשיך לוואטסאפ': 'ወደ ዋትስአፕ ለመቀጠል ብቅ ባይ መስኮቶችን ይፍቀዱ።',
        'שגיאה בהתחברות לוואטסאפ': 'የዋትስአፕ መግቢያን ማስጀመር አልተቻለም።',
        'לא ניתן להשלים את ההתחברות': 'መግቢያውን ማጠናቀቅ አልተቻለም።',
        'מספר הטלפון המאומת אינו תקין': 'የተረጋገጠው የስልክ ቁጥር ትክክል አይደለም።',
        'שגיאה באימות וואטסאפ': 'የዋትስአፕ ማረጋገጫ አልተሳካም።',
        'שאלות נפוצות': 'ተደጋጋሚ ጥያቄዎች',
        'אודות': 'ስለ እኛ',
        'שירותים': 'አገልግሎቶች',
        'פרטיות': 'ግላዊነት',
        'חזרה': 'ተመለስ',
        'TAXIPRO · כניסה מאובטחת': 'TAXIPRO · ደህንነቱ የተጠበቀ መግቢያ',
        'בואו נכיר!': 'እንተዋወቅ!',
        'ברוכים השבים!': 'እንኳን ተመለሱ!',
        'אימות קוד': 'ኮድ ማረጋገጥ',
        'הזינו את מספר הטלפון להמשך': 'ለመቀጠል ስልክ ቁጥርዎን ያስገቡ',
        'נשלח עבורכם קוד לוואטסאפ:': 'ኮድ ወደ ዋትስአፕ ተልኳል፦',
        'שם מלא': 'ሙሉ ስም',
        'מספר טלפון': 'ስልክ ቁጥር',
        'קוד אימות (6 ספרות)': 'የማረጋገጫ ኮድ (6 አሃዞች)',
        'המשך לוואטסאפ': 'ወደ ዋትስአፕ ቀጥል',
        'אמת והמשך': 'አረጋግጥ እና ቀጥል',
        'שינוי מספר טלפון': 'ስልክ ቁጥር ቀይር',
        'פרטי נסיעה ברורים': 'ግልጽ የጉዞ ዝርዝሮች',
        'מגדירים נקודת איסוף ויעד, ומוסיפים את הפרטים החשובים לנסיעה.': 'የመነሻ እና መድረሻ ቦታ ይግለጹ፣ አስፈላጊ የጉዞ ዝርዝሮችንም ያክሉ።',
        'מידע לפני שממשיכים': 'ከመቀጠልዎ በፊት መረጃ',
        'פרטי המחיר שמחושבים להזמנה מוצגים לפני שליחת הבקשה.': 'ለትዕዛዙ የተሰላው ዋጋ ጥያቄውን ከመላክዎ በፊት ይታያል።',
        'עדכונים לאורך הדרך': 'በጉዞው ላይ ዝማኔዎች',
        'לאחר יצירת הזמנה אפשר לעקוב אחר הסטטוס ופרטי הנהג הזמינים.': 'ትዕዛዝ ከፈጠሩ በኋላ ሁኔታውን እና ያሉትን የሹፌር ዝርዝሮች መከታተል ይችላሉ።',
        'חזרה לעמוד הראשי': 'ወደ ዋናው ገጽ ተመለስ',
        'TAXIPRO · הדרך שלך': 'TAXIPRO · ጉዞዎ',
        'נסיעה מתחילה': 'ጉዞ ይጀምራል',
        'בתכנון ברור.': 'በግልጽ እቅድ።',
        'TAXIPRO מרכזת את פרטי ההזמנה, המידע על הנסיעה והעדכונים הזמינים — כדי שיהיה קל להבין מה השלב הבא.': 'TAXIPRO የትዕዛዝ ዝርዝሮችን፣ የጉዞ መረጃን እና ዝማኔዎችን በአንድ ቦታ ያቀርባል።',
        'עקרונות השירות': 'የአገልግሎቱ አጠቃላይ እይታ',
        'מוכנים לתכנן את הנסיעה?': 'ጉዞዎን ለማቀድ ዝግጁ ነዎት?',
        'אפשר להתחיל בהזמנה או להכיר את האפשרויות לנוסעים.': 'ትዕዛዝ መጀመር ወይም ለተሳፋሪዎች ያሉትን አማራጮች ማወቅ ይችላሉ።',
        'להזמנת נסיעה': 'ጉዞ አስይዝ',
        'לשירותים': 'አገልግሎቶችን ይመልከቱ',
        'הזמנת נסיעה': 'ጉዞ ማስያዝ',
        'מזינים את כתובת האיסוף והיעד, מוסיפים פרטים רלוונטיים וממשיכים בתהליך ההזמנה.': 'የመነሻ እና መድረሻ አድራሻ ያስገቡ፣ አስፈላጊ ዝርዝሮችን ያክሉ እና ማስያዣውን ይቀጥሉ።',
        'תכנון מועד': 'ጊዜ ማቀድ',
        'בוחרים תאריך ושעה לנסיעה ומעדכנים את פרטי הנוסעים והמטען.': 'የጉዞ ቀንና ሰዓት ይምረጡ፣ የተሳፋሪዎችን እና የሻንጣ ዝርዝሮችን ያስገቡ።',
        'בדיקת פרטי המחיר': 'የዋጋ ዝርዝሮችን ይመልከቱ',
        'צופים בפרטי המחיר שמחושבים למסלול לפני שליחת בקשת הנסיעה.': 'የጉዞ ጥያቄውን ከመላክዎ በፊት የተሰላውን ዋጋ ይመልከቱ።',
        'מעקב והיסטוריה': 'ክትትል እና ታሪክ',
        'עוקבים אחר סטטוס הזמנה פעילה ובודקים את היסטוריית הנסיעות בחשבון.': 'ንቁ ትዕዛዝን ይከታተሉ እና የጉዞ ታሪክዎን ይመልከቱ።',
        'שירותי נוסעים · TAXIPRO': 'የተሳፋሪ አገልግሎቶች · TAXIPRO',
        'השירותים שלנו': 'አገልግሎቶቻችን',
        'הדרך שלך, צעד אחר צעד.': 'ጉዞዎ፣ ደረጃ በደረጃ።',
        'כל מה שצריך כדי לתכנן נסיעה, לשלוח הזמנה ולעקוב אחר הפרטים — בממשק אחד.': 'ጉዞን ለማቀድ፣ ትዕዛዝ ለመላክ እና ዝርዝሮችን ለመከታተል የሚያስፈልገው ሁሉ በአንድ መድረክ።',
        'אפשרויות הנסיעה': 'የጉዞ አማራጮች',
        'מתחילים בהזמנה?': 'ትዕዛዝ ለመጀመር ዝግጁ ነዎት?',
        'הזינו את פרטי המסלול כדי לראות את השלבים הבאים.': 'ቀጣይ ደረጃዎችን ለማየት የመንገድ ዝርዝሮችን ያስገቡ።',
        'מגדירים מסלול': 'መንገድ ይግለጹ',
        'מזינים נקודת איסוף ויעד, ויכולים להוסיף כתובות מדויקות והערות לנהג.': 'መነሻና መድረሻ ያስገቡ፤ ትክክለኛ አድራሻ እና ለሹፌሩ ማስታወሻ ማከል ይችላሉ።',
        'בוחרים מועד': 'ጊዜ ይምረጡ',
        'מציינים תאריך ושעה ומעדכנים את מספר הנוסעים ופרטי המטען.': 'ቀንና ሰዓት ይምረጡ፣ የተሳፋሪዎችን ቁጥር እና የሻንጣ ዝርዝሮችን ያስገቡ።',
        'בודקים מחיר': 'ዋጋውን ይመልከቱ',
        'רואים את פרטי המחיר שמחושבים למסלול לפני שליחת בקשת הנסיעה.': 'የጉዞ ጥያቄውን ከመላክዎ በፊት የተሰላውን ዋጋ ይመልከቱ።',
        'עוקבים אחרי ההזמנה': 'ትዕዛዙን ይከታተሉ',
        'לאחר יצירת הזמנה אפשר לראות את הסטטוס ואת פרטי הנהג הזמינים.': 'ትዕዛዝ ከፈጠሩ በኋላ ሁኔታውን እና ያሉትን የሹፌር ዝርዝሮች ይመልከቱ።',
        'חוזרים לפרטים': 'ዝርዝሮችን ይመልከቱ',
        'בפרופיל הנוסע אפשר לעיין בהיסטוריית הנסיעות ובהתראות שנשמרו בחשבון.': 'በተሳፋሪ መገለጫዎ ውስጥ የጉዞ ታሪክን እና የተቀመጡ ማሳወቂያዎችን ይመልከቱ።',
        'מנהלים פרופיל': 'መገለጫዎን ያስተዳድሩ',
        'פרטי החשבון והעדפות הנוסע מרוכזים באזור אישי אחד.': 'የመለያ ዝርዝሮች እና የተሳፋሪ ምርጫዎች በአንድ የግል ክፍል ይገኛሉ።',
        'TAXIPRO · מידע לנוסעים': 'TAXIPRO · ለተሳፋሪዎች መረጃ',
        'כל פרטי הנסיעה.': 'ሁሉም የጉዞ ዝርዝሮች።',
        'במקום אחד.': 'በአንድ ቦታ።',
        'מהזנת המסלול ועד עדכוני ההזמנה — כך נראים השלבים והכלים הזמינים לנוסעי TAXIPRO.': 'ከመንገድ ማስገባት እስከ ትዕዛዝ ዝማኔዎች ድረስ፤ ለTAXIPRO ተሳፋሪዎች ያሉ ደረጃዎችና መሣሪያዎች።',
        'האפשרויות והפרטים שיוצגו עשויים להשתנות בהתאם למסלול ולמצב ההזמנה.': 'የሚታዩ አማራጮችና ዝርዝሮች እንደ መንገዱ እና የትዕዛዙ ሁኔታ ሊለያዩ ይችላሉ።',
        'רוצים להתחיל לתכנן?': 'ማቀድ መጀመር ይፈልጋሉ?',
        'מלאו את פרטי המסלול כדי לראות את השלבים הבאים.': 'ቀጣይ ደረጃዎችን ለማየት የመንገድ ዝርዝሮችን ያስገቡ።',
        'איך נוכל לעזור? 🤔': 'እንዴት ልንረዳዎት እንችላለን? 🤔',
        'תשובות קצרות לשאלות על הזמנה, תשלום, מעקב ופרטי החשבון.': 'ስለ ማስያዣ፣ ክፍያ፣ ክትትል እና መለያ አጭር መልሶች።',
        'רוצים להמשיך להזמנה?': 'ወደ ማስያዣው መቀጠል ይፈልጋሉ?',
        'אפשר לחזור לעמוד הראשי ולהמשיך להזמנה או להתחבר לחשבון הנוסע.': 'ወደ ዋናው ገጽ ተመልሰው ጉዞ ማስያዝ ወይም ወደ ተሳፋሪ መለያዎ መግባት ይችላሉ።',
        'פתיחת האפליקציה': 'መተግበሪያውን ክፈት',
        'טוען...': 'በመጫን ላይ...',
        'טוען נתונים...': 'ውሂብ በመጫን ላይ...',
        'לא ניתן לטעון את היסטוריית הנסיעות כרגע.': 'የጉዞ ታሪክን አሁን መጫን አልተቻለም።',
        'הזמן מונית': 'ታክሲ ያስይዙ',
        'שלום, אורח': 'ሰላም፣ እንግዳ',
        'התחבר כדי לשמור נסיעות ולצבור הטבות': 'ጉዞዎችን ለማስቀመጥ እና የመለያ ባህሪያትን ለመጠቀም ይግቡ',
        'אין התראות חדשות': 'አዲስ ማሳወቂያ የለም',
        'היסטוריית נסיעות': 'የጉዞ ታሪክ',
        'אין היסטוריית נסיעות': 'የጉዞ ታሪክ የለም',
        'נסיעות שהושלמו': 'የተጠናቀቁ ጉዞዎች',
        'הוצאות בנסיעות שהושלמו': 'በተጠናቀቁ ጉዞዎች ላይ የወጣ ገንዘብ',
        'נסיעות אחרונות': 'የቅርብ ጊዜ ጉዞዎች',
        'אין נסיעות עדיין': 'ገና ጉዞ የለም',
        'הזמן את הנסיעה הראשונה שלך ←': 'የመጀመሪያ ጉዞዎን ያስይዙ ←',
        'הכל': 'ሁሉም',
        'סקירה': 'አጠቃላይ እይታ',
        'נסיעות': 'ጉዞዎች',
        'התראות': 'ማሳወቂያዎች',
        'הגדרות': 'ቅንብሮች',
        'התנתק': 'ውጣ',
        'ערוך פרטים': 'ዝርዝሮችን አርትዕ',
        'שמור שינויים': 'ለውጦችን አስቀምጥ',
        'ביטול': 'ይቅር',
        'לא נמצאו הזמנות': 'ትዕዛዞች አልተገኙም',
        'ממתין': 'በመጠባበቅ ላይ',
        'מחפש נהג': 'ሹፌር በመፈለግ ላይ',
        'נהג שובץ': 'ሹፌር ተመድቧል',
        'בנסיעה': 'በጉዞ ላይ',
        'הושלם': 'ተጠናቋል',
        'בוטל': 'ተሰርዟል',
        'קישור שגוי': 'የተሳሳተ አገናኝ',
        'מזהה ההזמנה חסר. לא ניתן לדרג נסיעה ללא קישור תקין.': 'የትዕዛዝ መለያ ጠፍቷል። ጉዞን ለመገምገም ትክክለኛ አገናኝ ያስፈልጋል።',
        'תודה!': 'እናመሰግናለን!',
        'המשוב שלך עוזר לנו להשתפר ולהציע שירות טוב יותר.': 'አስተያየትዎ አገልግሎታችንን እንድናሻሽል ይረዳናል።',
        'דרג את הנסיעה': 'ጉዞውን ይገምግሙ',
        'איך הייתה הנסיעה?': 'ጉዞው እንዴት ነበር?',
        'גרוע': 'መጥፎ',
        'לא טוב': 'ጥሩ አይደለም',
        'בסדר': 'መጠነኛ',
        'טוב': 'ጥሩ',
        'מצוין!': 'በጣም ጥሩ!',
        'הערות נוספות (אופציונלי)': 'ተጨማሪ አስተያየት (አማራጭ)',
        'ספר לנו עוד על החוויה שלך...': 'ስለ ተሞክሮዎ ተጨማሪ ይንገሩን...',
        'שולח...': 'በመላክ ላይ...',
        'שלח דירוג': 'ግምገማ ላክ',
        'דלג בינתיים': 'ለጊዜው ዝለል',
        'חזרה למגזין': 'ወደ መጽሔቱ ተመለስ',
        'שתף מאמר': 'ጽሑፉን አጋራ',
        'נכתב על ידי': 'ደራሲ',
        'צריכים נסיעה? אל תתבססו על שמועות.': 'ጉዞ ይፈልጋሉ? ዝርዝሮቹን ያረጋግጡ።',
        'הזמן עכשיו': 'አሁን ያስይዙ',
        'מגזין המוניות של ישראל 🚕': 'የእስራኤል ታክሲ መጽሔት 🚕',
        'חזרה למגזין המוניות': 'ወደ ታክሲ መጽሔቱ ተመለስ'
    }
};

const supplementalMessages: Record<string, readonly [string, string, string]> = {
    '20 המאמרים המובילים לקבלת מוניות בשנת 2026. טיפים לתעריפים, הימנעות מעוקץ, הזמנות בזמן אמת לשדה התעופה ועוד.': ['20 главных статей о заказе такси в 2026 году: тарифы, защита от мошенничества, заказ такси в аэропорт и многое другое.', '20 articles incontournables sur les taxis en 2026 : tarifs, prévention des arnaques, réservation pour l’aéroport et bien plus.','20 በ2026 ታክሲ ስለማግኘት ዋና ጽሑፎች፤ ዋጋዎች፣ ከማጭበርበር መጠበቅ፣ የአየር ማረፊያ ቦታ ማስያዝ እና ሌሎችም።'],
    'TAXIPRO מרכזת את פרטי הזמנת הנסיעה, המידע על המסלול והעדכונים הזמינים בחשבון הנוסע.': ['TAXIPRO объединяет сведения о заказе, маршруте и доступных обновлениях в аккаунте пассажира.', 'TAXIPRO regroupe les détails de réservation, les informations sur l’itinéraire et les mises à jour disponibles dans le compte passager.', 'TAXIPRO የጉዞ ማስያዣ ዝርዝሮችን፣ የመንገድ መረጃን እና በተሳፋሪው መለያ ውስጥ ያሉ ዝማኔዎችን በአንድ ቦታ ያሰባስባል።'],
    'אודות TAXIPRO': ['О TAXIPRO', 'À propos de TAXIPRO', 'ስለ TAXIPRO'],
    'אודות החברה': ['О компании', 'À propos de l’entreprise', 'ስለ ኩባንያው'],
    'אימייל': ['Электронная почта', 'E-mail', 'ኢሜይል'],
    'אין תוצאות': ['Нет результатов', 'Aucun résultat', 'ውጤት የለም'],
    'איפה?': ['Где?', 'Où ?', 'የት?'],
    'אירעה שגיאה בשליחת ההזמנה, אנא נסו שוב.': ['Не удалось отправить заказ. Попробуйте ещё раз.', 'Une erreur est survenue lors de l’envoi de la réservation. Veuillez réessayer.', 'ማስያዣውን መላክ አልተቻለም። እባክዎ እንደገና ይሞክሩ።'],
    'אירעה שגיאה, נסו שוב.': ['Произошла ошибка. Попробуйте ещё раз.', 'Une erreur est survenue. Veuillez réessayer.', 'ስህተት ተከስቷል። እንደገና ይሞክሩ።'],
    'אמצעי תשלום': ['Способ оплаты', 'Mode de paiement', 'የክፍያ ዘዴ'],
    'אמצעי תשלום לא צוין': ['Способ оплаты не указан', 'Mode de paiement non indiqué', 'የክፍያ ዘዴ አልተገለጸም'],
    'אפשרויות הנסיעה ב-TAXIPRO': ['Варианты поездок с TAXIPRO', 'Les options de trajet avec TAXIPRO', 'የTAXIPRO የጉዞ አማራጮች'],
    'אתר אותי': ['Определить моё местоположение', 'Me localiser', 'አካባቢዬን ፈልግ'],
    'בדרך אליך': ['В пути к вам', 'En route vers vous', 'ወደ እርስዎ እየመጣ ነው'],
    'בחירת מועד נסיעה': ['Выбор времени поездки', 'Choix de l’horaire du trajet', 'የጉዞ ጊዜ ምርጫ'],
    'בחר עיר...': ['Выберите город...', 'Choisissez une ville...', 'ከተማ ይምረጡ...'],
    'ביט / פייבוקס': ['Bit / Paybox', 'Bit / Paybox', 'Bit / Paybox'],
    'ביטול הזמנה': ['Отменить заказ', 'Annuler la réservation', 'ማስያዣውን ሰርዝ'],
    'גרסה': ['Версия', 'Version', 'ስሪት'],
    'דירוג': ['Оценка', 'Évaluation', 'ደረጃ'],
    'דירוג הנהג': ['Оценка водителя', 'Évaluation du chauffeur', 'የአሽከርካሪው ደረጃ'],
    'האם לבטל את ההזמנה?': ['Отменить заказ?', 'Voulez-vous annuler la réservation ?', 'ማስያዣውን መሰረዝ ይፈልጋሉ?'],
    'האפליקציה תמצא עבורכם נהג קרוב ותציג מחיר שקוף לפני.': ['Приложение найдёт ближайшего водителя и заранее покажет прозрачную цену.', 'L’application trouvera un chauffeur à proximité et affichera le prix à l’avance.', 'መተግበሪያው በአቅራቢያዎ ያለ አሽከርካሪ ያገኛል እና ዋጋውን አስቀድሞ ያሳያል።'],
    'הגיע': ['Прибыл', 'Arrivé', 'ደርሷል'],
    'מספר בניין': ['Номер здания', 'Numéro du bâtiment', 'የሕንፃ ቁጥር'],
    'למשל 12 או 12א': ['Например, 12 или 12А', 'Par exemple, 12 ou 12A', 'ለምሳሌ 12 ወይም 12A'],
    'מספר הבניין ארוך מדי': ['Номер здания слишком длинный', 'Le numéro du bâtiment est trop long', 'የሕንፃው ቁጥር በጣም ረጅም ነው'],
    'מספר בניין לא תקין': ['Неверный номер здания', 'Numéro de bâtiment invalide', 'ትክክል ያልሆነ የሕንፃ ቁጥር'],
    'הזמינו מונית עכשיו': ['Закажите такси сейчас', 'Réservez un taxi maintenant', 'አሁን ታክሲ ያስይዙ'],
    'הזמינו נסיעה נוספת': ['Заказать ещё одну поездку', 'Réserver un autre trajet', 'ሌላ ጉዞ ያስይዙ'],
    'הזמנה לא נמצאה': ['Заказ не найден', 'Réservation introuvable', 'ማስያዣው አልተገኘም'],
    'הזמנת נסיעה, בחירת מועד, בדיקת פרטי מחיר ומעקב אחר סטטוס ההזמנה באמצעות TAXIPRO.': ['Закажите поездку, выберите время, проверьте цену и отслеживайте статус заказа с TAXIPRO.', 'Réservez un trajet, choisissez l’horaire, consultez le prix et suivez votre réservation avec TAXIPRO.', 'በTAXIPRO ጉዞ ያስይዙ፣ ጊዜ ይምረጡ፣ የዋጋ ዝርዝሮችን ይመልከቱ እና የማስያዣውን ሁኔታ ይከታተሉ።'],
    'הזמנת מונית': ['Заказать такси', 'Réserver un taxi', 'ታክሲ ያስይዙ'],
    'הזמנתך הושלמה!': ['Ваш заказ оформлен!', 'Votre réservation est terminée !', 'ማስያዣዎ ተጠናቋል!'],
    'הזמנתי מונית ב-TAXIPRO, עקבו אחרי כאן:': ['Я заказал(а) такси через TAXIPRO. Отслеживайте поездку здесь:', 'J’ai réservé un taxi avec TAXIPRO. Suivez le trajet ici :', 'በTAXIPRO ታክሲ አስይዣለሁ። ጉዞውን እዚህ ይከታተሉ፦'],
    'הזן את מספר ההזמנה לצפייה בסטטוס': ['Введите номер заказа, чтобы посмотреть его статус', 'Saisissez le numéro de réservation pour consulter son statut', 'ሁኔታውን ለማየት የማስያዣ ቁጥሩን ያስገቡ'],
    'הזן רחוב...': ['Введите улицу...', 'Saisissez la rue...', 'የመንገድ ስም ያስገቡ...'],
    'היסטוריה': ['История', 'Historique', 'ታሪክ'],
    'הכירו את חוויית הזמנת הנסיעה של TAXIPRO: הזנת פרטי מסלול, בדיקת פרטי ההזמנה ומעקב אחר הסטטוס.': ['Познакомьтесь с оформлением поездки в TAXIPRO: укажите маршрут, проверьте заказ и отслеживайте его статус.', 'Découvrez la réservation avec TAXIPRO : indiquez l’itinéraire, vérifiez les détails et suivez le statut.', 'የTAXIPRO የጉዞ ማስያዣን ይወቁ፤ መንገድን ያስገቡ፣ ዝርዝሮቹን ይመልከቱ እና ሁኔታውን ይከታተሉ።'],
    'הכירו את שלבי הזמנת הנסיעה ב-TAXIPRO: מסלול, מועד, פרטי מחיר, מעקב ופרופיל נוסע.': ['Узнайте, как заказать поездку в TAXIPRO: маршрут, время, цена, отслеживание и профиль пассажира.', 'Découvrez les étapes de réservation avec TAXIPRO : itinéraire, horaire, prix, suivi et profil passager.', 'የTAXIPRO የጉዞ ማስያዣ ደረጃዎችን ይወቁ፤ መንገድ፣ ጊዜ፣ ዋጋ፣ ክትትል እና የተሳፋሪ መገለጫ።'],
    'המאמר לא נמצא': ['Статья не найдена', 'Article introuvable', 'ጽሑፉ አልተገኘም'],
    'המונית שלי בדרך!': ['Моё такси уже едет!', 'Mon taxi est en route !', 'ታክሲዬ እየመጣ ነው!'],
    'המחיר לא חושב אוטומטית — לחצו על „צפייה במחיר סופי” לחישוב ידני': ['Цена не рассчитана автоматически — нажмите «Посмотреть итоговую цену», чтобы рассчитать её вручную.', 'Le prix n’a pas été calculé automatiquement — cliquez sur « Voir le prix final » pour le calculer manuellement.', 'ዋጋው በራስ-ሰር አልተሰላም — በእጅ ለማስላት «የመጨረሻ ዋጋን ይመልከቱ» የሚለውን ይጫኑ።'],
    'המשך לשלב הבא': ['Перейти к следующему шагу', 'Passer à l’étape suivante', 'ወደ ቀጣዩ ደረጃ ይቀጥሉ'],
    'הערות כלליות': ['Общие примечания', 'Remarques générales', 'አጠቃላይ ማስታወሻዎች'],
    'הערות לנהג (אפשר להשאיר ריק)': ['Примечания для водителя (необязательно)', 'Remarques pour le chauffeur (facultatif)', 'ለአሽከርካሪው ማስታወሻ (አማራጭ)'],
    'הקישור הועתק ללוח!': ['Ссылка скопирована!', 'Lien copié !', 'አገናኙ ተቀድቷል!'],
    'הקפיצו את הנסיעה לראש התור': ['Поднимите поездку выше в очереди', 'Faites remonter votre trajet dans la file', 'ጉዞዎን በወረፋው ውስጥ ወደ ላይ ያንቀሳቅሱ'],
    'התנתק מהחשבון': ['Выйти из аккаунта', 'Se déconnecter du compte', 'ከመለያው ውጣ'],
    'התנתקות': ['Выход', 'Déconnexion', 'ውጣ'],
    'התקשר לנהג': ['Позвонить водителю', 'Appeler le chauffeur', 'ለአሽከርካሪው ይደውሉ'],
    'התשלום מתבצע ישירות מול הנהג. האתר אינו גובה תשלום מהנוסע.': ['Оплата производится напрямую водителю. Сайт не взимает плату с пассажира.', 'Le paiement s’effectue directement auprès du chauffeur. Le site ne facture pas le passager.', 'ክፍያው በቀጥታ ለአሽከርካሪው ይፈጸማል። ድረ-ገጹ ከተሳፋሪው ክፍያ አያስከፍልም።'],
    'זיהוי מיקום לא נתמך בדפדפן זה': ['Этот браузер не поддерживает определение местоположения', 'La localisation n’est pas prise en charge par ce navigateur', 'ይህ አሳሽ አካባቢን ማወቅ አይደግፍም'],
    'חפש הזמנה': ['Найти заказ', 'Rechercher une réservation', 'ማስያዣ ፈልግ'],
    'טיסה (אופציונלי)': ['Номер рейса (необязательно)', 'Vol (facultatif)', 'በረራ (አማራጭ)'],
    'טלפון נייד': ['Мобильный телефон', 'Téléphone portable', 'ሞባይል ስልክ'],
    'טלפון שהוזן בהזמנה': ['Телефон, указанный при заказе', 'Téléphone indiqué lors de la réservation', 'በማስያዣው ላይ የተጻፈ ስልክ'],
    'יש לחשב מחיר': ['Сначала рассчитайте цену', 'Veuillez calculer le prix', 'እባክዎ ዋጋውን ያስሉ'],
    'ישראל ישראלי': ['Имя Фамилия', 'Jean Dupont', 'ሙሉ ስም'],
    'כל עדכוני הנסיעות יופיעו כאן': ['Здесь будут отображаться обновления поездок', 'Les mises à jour de vos trajets apparaîtront ici', 'የጉዞ ዝማኔዎች እዚህ ይታያሉ'],
    'כרטיס אשראי': ['Банковская карта', 'Carte bancaire', 'የባንክ ካርድ'],
    'כתובת מדויקת': ['Точный адрес', 'Adresse exacte', 'ትክክለኛ አድራሻ'],
    'לא הצלחנו לזהות את המיקום שלך. ודא שהרשאות המיקום מאושרות.': ['Не удалось определить ваше местоположение. Проверьте разрешение на доступ к геоданным.', 'Nous n’avons pas pu vous localiser. Vérifiez que l’accès à la localisation est autorisé.', 'አካባቢዎን ማወቅ አልተቻለም። የአካባቢ ፈቃዱ መኖሩን ያረጋግጡ።'],
    'לא ניתן לשלוח את הדירוג כרגע. אפשר לנסות שוב מאוחר יותר.': ['Сейчас не удалось отправить оценку. Попробуйте позже.', 'L’évaluation ne peut pas être envoyée pour le moment. Réessayez plus tard.', 'ግምገማውን አሁን መላክ አልተቻለም። ቆይተው እንደገና ይሞክሩ።'],
    'להמשך': ['Continuer', 'Continuer', 'ይቀጥሉ'],
    'ללא': ['Нет', 'Aucun', 'የለም'],
    'לפרופיל ולהיסטוריית הנסיעות': ['К профилю и истории поездок', 'Profil et historique des trajets', 'ወደ መገለጫ እና የጉዞ ታሪክ'],
    'מאיפה לאסוף אותך?': ['Откуда вас забрать?', 'Où faut-il venir vous chercher ?', 'ከየት እንውሰድዎ?'],
    'מאתר נהגים באזורך...': ['Ищем водителей поблизости...', 'Recherche de chauffeurs à proximité...', 'በአቅራቢያዎ ያሉ አሽከርካሪዎችን በመፈለግ ላይ...'],
    'מבטל...': ['Отмена...', 'Annulation...', 'በመሰረዝ ላይ...'],
    'מגזין TAXIPRO': ['Журнал TAXIPRO', 'Magazine TAXIPRO', 'የTAXIPRO መጽሔት'],
    'מדיניות פרטיות': ['Политика конфиденциальности', 'Politique de confidentialité', 'የግላዊነት መመሪያ'],
    'מזהה עיר... נא לבחור עיר ידנית אם האיתור האוטומטי לא הצליח': ['Определяем город... Если не удалось определить автоматически, выберите город вручную', 'Détection de la ville... Si elle ne peut pas être détectée automatiquement, choisissez-la manuellement', 'ከተማውን በመለየት ላይ... በራስ-ሰር ካልተሳካ እባክዎ በእጅ ይምረጡ'],
    'מזוודות': ['Багаж', 'Bagages', 'ሻንጣዎች'],
    'מזומן לנהג': ['Наличными водителю', 'Espèces au chauffeur', 'ለአሽከርካሪው በጥሬ ገንዘብ'],
    'מחיר הנסיעה': ['Стоимость поездки', 'Prix du trajet', 'የጉዞ ዋጋ'],
    'מחפש': ['Поиск', 'Recherche', 'በመፈለግ ላይ'],
    'מחפש נהג...': ['Ищем водителя...', 'Recherche d’un chauffeur...', 'አሽከርካሪ በመፈለግ ላይ...'],
    'מחשב נתונים...': ['Рассчитываем...', 'Calcul en cours...', 'በማስላት ላይ...'],
    'מידע ושירות לנוסעים': ['Информация и услуги для пассажиров', 'Informations et services aux passagers', 'ለተሳፋሪዎች መረጃ እና አገልግሎቶች'],
    'מוקד שירות:': ['Служба поддержки:', 'Service client :', 'የደንበኛ አገልግሎት፦'],
    'מספר הזמנה (לדוגמה 1020)': ['Номер заказа (например, 1020)', 'Numéro de réservation (par exemple, 1020)', 'የማስያዣ ቁጥር (ለምሳሌ 1020)'],
    'מספר הזמנה:': ['Номер заказа:', 'Numéro de réservation :', 'የማስያዣ ቁጥር፦'],
    'מספר חייב להתחיל ב-05': ['Номер должен начинаться с 05', 'Le numéro doit commencer par 05', 'ቁጥሩ በ05 መጀመር አለበት'],
    'מספר טלפון לא תקין': ['Неверный номер телефона', 'Numéro de téléphone invalide', 'የስልክ ቁጥሩ ትክክል አይደለም'],
    'מעבר לפרופיל ולהתראות': ['Перейти к профилю и уведомлениям', 'Accéder au profil et aux notifications', 'ወደ መገለጫ እና ማሳወቂያዎች ይሂዱ'],
    'מעקב הזמנה': ['Отслеживание заказа', 'Suivi de réservation', 'የማስያዣ ክትትል'],
    'מערכת דיגיטלית להזמנת נסיעות ולעדכון נוסעים בפרטי ההזמנה.': ['Цифровая система для заказа поездок и получения обновлений о заказе.', 'Une plateforme numérique pour réserver des trajets et recevoir des mises à jour.', 'ጉዞ ለማስያዝ እና የማስያዣ ዝማኔዎችን ለማግኘት የዲጂታል ስርዓት።'],
    'מרכז עזרה': ['Центр помощи', 'Centre d’aide', 'የእገዛ ማዕከል'],
    'מתוך': ['из', 'sur', 'ከ'],
    'מתי לאסוף אותך?': ['Когда вас забрать?', 'À quelle heure venir vous chercher ?', 'መቼ እንውሰድዎ?'],
    'מתי?': ['Когда?', 'Quand ?', 'መቼ?'],
    'נא לבחור דירוג (לפחות כוכב אחד).': ['Выберите оценку (не менее одной звезды).', 'Veuillez choisir une note (au moins une étoile).', 'እባክዎ ደረጃ ይምረጡ (ቢያንስ አንድ ኮከብ)።'],
    'נא לבחור עיר איסוף': ['Выберите город отправления', 'Veuillez choisir la ville de départ', 'የመነሻ ከተማ ይምረጡ'],
    'נא לבחור עיר יעד': ['Выберите город назначения', 'Veuillez choisir la ville d’arrivée', 'የመድረሻ ከተማ ይምረጡ'],
    'נא להזין עיר מוצא ועיר יעד לפני חישוב המחיר.': ['Укажите города отправления и назначения перед расчётом цены.', 'Saisissez les villes de départ et d’arrivée avant de calculer le prix.', 'ዋጋውን ከማስላትዎ በፊት የመነሻ እና የመድረሻ ከተሞችን ያስገቡ።'],
    'יש להשלים את פרטי החובה לפני חישוב המחיר.': ['Перед расчётом цены заполните обязательные данные заказа.', 'Renseignez les informations obligatoires de la réservation avant de calculer le prix.', 'ዋጋውን ከማስላትዎ በፊት አስፈላጊ የማስያዣ ዝርዝሮችን ይሙሉ።'],
    'נא להזין קוד בן 6 ספרות': ['Введите шестизначный код', 'Saisissez le code à 6 chiffres', 'ባለ 6 አሃዝ ኮድ ያስገቡ'],
    'נא להזין שם מלא': ['Введите полное имя', 'Veuillez saisir votre nom complet', 'ሙሉ ስምዎን ያስገቡ'],
    'נהג בדרך': ['Водитель в пути', 'Chauffeur en route', 'አሽከርካሪው በመንገድ ላይ ነው'],
    'נהג ממתין': ['Водитель ожидает', 'Le chauffeur attend', 'አሽከርካሪው እየጠበቀ ነው'],
    'נהג:': ['Водитель:', 'Chauffeur :', 'አሽከርካሪ፦'],
    'נוסעים': ['Пассажиры', 'Passagers', 'ተሳፋሪዎች'],
    'נסיעה בדרך למציאת נהג. נשלח לך עדכון כשהיא שובצה.': ['Подбираем водителя для поездки. Мы сообщим, когда он будет назначен.', 'Nous recherchons un chauffeur. Vous serez informé dès qu’il sera attribué.', 'ለጉዞዎ አሽከርካሪ እየፈለግን ነው። ሲመደብ እናሳውቅዎታለን።'],
    'נסיעה בטוחה ומהירה מחכה לך': ['Вас ждёт безопасная и быстрая поездка', 'Un trajet sûr et rapide vous attend', 'ደህንነቱ የተጠበቀ እና ፈጣን ጉዞ ይጠብቅዎታል'],
    'סה״כ': ['Итого', 'Total', 'ድምር'],
    'סה״כ לתשלום משוער': ['Предварительная сумма к оплате', 'Montant total estimé', 'ግምታዊ ጠቅላላ ክፍያ'],
    'סיכום מחיר': ['Расчёт стоимости', 'Récapitulatif du prix', 'የዋጋ ማጠቃለያ'],
    'סקירה של אפשרויות הזמנת הנסיעה והמעקב הזמינות לנוסעים.': ['Обзор доступных пассажирам способов заказа и отслеживания поездок.', 'Aperçu des options de réservation et de suivi proposées aux passagers.', 'ለተሳፋሪዎች ያሉ የማስያዣ እና የክትትል አማራጮች ማጠቃለያ።'],
    'עדכון המחיר (לאחר שינוי היעד)': ['Обновить цену (после изменения пункта назначения)', 'Actualiser le prix (après modification de la destination)', 'ዋጋውን አዘምን (መድረሻውን ከቀየሩ በኋላ)'],
    'עיר': ['Город', 'Ville', 'ከተማ'],
    'ערוך': ['Изменить', 'Modifier', 'አርትዕ'],
    'פרטי המחיר, הנהג והנסיעה הזמינים יוצגו בהתאם להזמנה.': ['Доступные сведения о цене, водителе и поездке будут показаны в соответствии с заказом.', 'Les informations disponibles sur le prix, le chauffeur et le trajet seront affichées selon la réservation.', 'ስለ ዋጋ፣ አሽከርካሪ እና ጉዞ ያለው መረጃ በማስያዣው መሠረት ይታያል።'],
    'פרטי הנוסע והנסיעה': ['Данные пассажира и поездки', 'Détails du passager et du trajet', 'የተሳፋሪ እና የጉዞ ዝርዝሮች'],
    'פרטי מסלול לפני שליחה': ['Маршрут перед отправкой', 'Itinéraire avant l’envoi', 'ከመላክዎ በፊት የመንገድ ዝርዝሮች'],
    'פרטים': ['Детали', 'Détails', 'ዝርዝሮች'],
    'פרטים אישיים': ['Личные данные', 'Informations personnelles', 'የግል መረጃ'],
    'צפה במחיר סופי': ['Посмотреть итоговую цену', 'Voir le prix final', 'የመጨረሻ ዋጋን ይመልከቱ'],
    'צפייה בפרטי מחיר': ['Посмотреть сведения о цене', 'Consulter le détail du prix', 'የዋጋ ዝርዝሮችን ይመልከቱ'],
    'קוד שגוי': ['Неверный код', 'Code incorrect', 'የተሳሳተ ኮድ'],
    'קישור חוות הדעת אינו תקין. יש לפתוח את הקישור מהודעת הנסיעה.': ['Ссылка для отзыва недействительна. Откройте ссылку из сообщения о поездке.', 'Le lien d’avis est invalide. Ouvrez le lien reçu dans le message relatif au trajet.', 'የግምገማ አገናኙ ትክክል አይደለም። ከጉዞ መልዕክቱ ያለውን አገናኝ ይክፈቱ።'],
    'קראו עוד עלינו': ['Подробнее о нас', 'En savoir plus sur nous', 'ስለ እኛ ተጨማሪ ያንብቡ'],
    'שגיאה באימות קוד': ['Не удалось подтвердить код', 'Impossible de vérifier le code', 'ኮዱን ማረጋገጥ አልተቻለም'],
    'שגיאה בביטול': ['Не удалось отменить', 'Échec de l’annulation', 'መሰረዝ አልተቻለም'],
    'שגיאה בביטול ההזמנה': ['Не удалось отменить заказ', 'Impossible d’annuler la réservation', 'ማስያዣውን መሰረዝ አልተቻለም'],
    'שגיאה בהתחברות עם גוגל': ['Ошибка входа через Google', 'Erreur de connexion avec Google', 'በGoogle መግባት አልተሳካም'],
    'שגיאה בחישוב מחיר': ['Ошибка расчёта цены', 'Erreur lors du calcul du prix', 'ዋጋውን በማስላት ላይ ስህተት ተከስቷል'],
    'שגיאה בשליחת הדירוג.': ['Не удалось отправить оценку.', 'Erreur lors de l’envoi de l’évaluation.', 'ግምገማውን መላክ አልተቻለም።'],
    'שגיאה בשליחת הקוד': ['Не удалось отправить код', 'Impossible d’envoyer le code', 'ኮዱን መላክ አልተቻለም'],
    'שגיאה בתקשורת לשליחת קוד': ['Ошибка связи при отправке кода', 'Erreur de communication lors de l’envoi du code', 'ኮዱን በመላክ ላይ የግንኙነት ስህተት'],
    'שגיאת תקשורת': ['Ошибка связи', 'Erreur de communication', 'የግንኙነት ስህተት'],
    'שגיאת תקשורת בחישוב מחיר': ['Ошибка связи при расчёте цены', 'Erreur de communication lors du calcul du prix', 'ዋጋውን በማስላት ላይ የግንኙነት ስህተት'],
    'שגיאת תקשורת, אנא נסו שוב מאוחר יותר.': ['Ошибка связи. Попробуйте позже.', 'Erreur de communication. Veuillez réessayer plus tard.', 'የግንኙነት ስህተት። እባክዎ ቆይተው እንደገና ይሞክሩ።'],
    'שולחים את ההזמנה...': ['Отправляем заказ...', 'Envoi de la réservation...', 'ማስያዣውን በመላክ ላይ...'],
    'שם הלקוח': ['Имя пассажира', 'Nom du passager', 'የተሳፋሪው ስም'],
    'שם מלא חייב להכיל לפחות 2 תווים': ['Полное имя должно содержать не менее 2 символов', 'Le nom complet doit comporter au moins 2 caractères', 'ሙሉ ስም ቢያንስ 2 ቁምፊዎች ሊኖሩት ይገባል'],
    'שמירת הפרופיל נכשלה': ['Не удалось сохранить профиль', 'Échec de l’enregistrement du profil', 'መገለጫውን ማስቀመጥ አልተቻለም'],
    'שעת איסוף': ['Время подачи', 'Heure de prise en charge', 'የመውሰጃ ሰዓት'],
    'שתף נסיעה': ['Поделиться поездкой', 'Partager le trajet', 'ጉዞውን አጋራ'],
    'תאריך איסוף': ['Дата подачи', 'Date de prise en charge', 'የመውሰጃ ቀን'],
    'תמריץ לנהג': ['Вознаграждение водителю', 'Prime pour le chauffeur', 'ለአሽከርካሪ ማበረታቻ'],
    'תמריץ עידוד מיוחד': ['Специальное дополнительное вознаграждение', 'Bonus d’encouragement spécial', 'ልዩ የማበረታቻ ጉርሻ'],
    'תקלה באימות גוגל': ['Ошибка проверки Google', 'Échec de la vérification Google', 'የGoogle ማረጋገጫ አልተሳካም'],
    'תשובות לשאלות נפוצות על הזמנת נסיעה, פרטי מחיר, תשלום, מעקב ופרופיל נוסע.': ['Ответы на частые вопросы о заказе поездки, цене, оплате, отслеживании и профиле пассажира.', 'Réponses aux questions fréquentes sur la réservation, le prix, le paiement, le suivi et le profil passager.', 'ስለ ጉዞ ማስያዣ፣ ዋጋ፣ ክፍያ፣ ክትትል እና የተሳፋሪ መገለጫ ለሚነሱ ተደጋጋሚ ጥያቄዎች መልሶች።'],
    '🕐 ההזמנה ממתינה לאישור תשלום מהתחנה. נעדכן אותך לאחר האישור.': ['🕐 Заказ ожидает подтверждения оплаты диспетчерской. Мы сообщим вам после подтверждения.', '🕐 La réservation attend la confirmation du paiement par la centrale. Nous vous informerons dès qu’il sera confirmé.', '🕐 ማስያዣው ከጣቢያው የክፍያ ማረጋገጫ እየጠበቀ ነው። ከተረጋገጠ በኋላ እናሳውቅዎታለን።']
    ,'איך מבטלים הזמנה?': ['Как отменить заказ?', 'Comment annuler une réservation ?', 'ማስያዣን እንዴት መሰረዝ ይቻላል?']
    ,'איך מוצג מחיר הנסיעה?': ['Как отображается стоимость поездки?', 'Comment le prix du trajet est-il affiché ?', 'የጉዞ ዋጋ እንዴት ይታያል?']
    ,'איך מזמינים נסיעה?': ['Как заказать поездку?', 'Comment réserver un trajet ?', 'ጉዞ እንዴት ማስያዝ ይቻላል?']
    ,'איך עוקבים אחרי הזמנה?': ['Как отслеживать заказ?', 'Comment suivre une réservation ?', 'ማስያዣን እንዴት መከታተል ይቻላል?']
    ,'אילו אמצעי תשלום מוצגים בהזמנה?': ['Какие способы оплаты доступны при заказе?', 'Quels modes de paiement sont proposés lors de la réservation ?', 'በማስያዣ ጊዜ ምን የክፍያ ዘዴዎች ይቀርባሉ?']
    ,'איפה נמצאים פרטי החשבון והיסטוריית הנסיעות?': ['Где найти данные аккаунта и историю поездок?', 'Où trouver les informations du compte et l’historique des trajets ?', 'የመለያ ዝርዝሮችን እና የጉዞ ታሪክን የት ማግኘት ይቻላል?']
    ,'אם ביטול זמין עבור מצב ההזמנה, יופיע במסך המעקב כפתור לביטול. יש לאשר את הפעולה בחלון האישור.': ['Если отмена доступна для текущего статуса заказа, на экране отслеживания появится кнопка отмены. Подтвердите действие в диалоговом окне.', 'Si l’annulation est disponible pour le statut de la réservation, un bouton apparaîtra sur l’écran de suivi. Confirmez l’action dans la fenêtre de dialogue.', 'ለማስያዣው ሁኔታ መሰረዝ ከተፈቀደ፣ በክትትል ማያ ገጹ ላይ የመሰረዣ ቁልፍ ይታያል። በማረጋገጫ መስኮቱ ውስጥ ያረጋግጡ።']
    ,'אפשר לבחור תאריך ושעה מראש?': ['Можно ли заранее выбрать дату и время?', 'Puis-je choisir une date et une heure à l’avance ?', 'ቀን እና ሰዓት አስቀድሞ መምረጥ ይቻላል?']
    ,'אפשר להזין פרטים נוספים לנסיעה?': ['Можно ли добавить дополнительные сведения о поездке?', 'Puis-je ajouter des détails sur le trajet ?', 'ስለ ጉዞው ተጨማሪ ዝርዝሮችን ማስገባት ይቻላል?']
    ,'בדקו שמספר ההזמנה ומספר הטלפון שהוזנו תואמים להזמנה. אם המידע עדיין לא מופיע, אפשר לנסות שוב מאוחר יותר.': ['Проверьте, что номер заказа и телефон совпадают с данными заказа. Если сведения всё ещё не отображаются, попробуйте позже.', 'Vérifiez que le numéro de réservation et le téléphone correspondent à la réservation. Si les informations ne s’affichent toujours pas, réessayez plus tard.', 'የማስያዣ ቁጥሩ እና የስልክ ቁጥሩ ከማስያዣው ጋር መዛመዳቸውን ያረጋግጡ። መረጃው ካልታየ ቆይተው እንደገና ይሞክሩ።']
    ,'בטופס ההזמנה מופיעות האפשרויות הזמינות, כגון מזומן, ביט/פייבוקס או כרטיס אשראי. התשלום מתבצע ישירות מול הנהג; האתר אינו גובה תשלום מהנוסע.': ['В форме заказа отображаются доступные способы оплаты, например наличные, Bit/Paybox или банковская карта. Оплата производится напрямую водителю; сайт не взимает плату с пассажира.', 'Le formulaire affiche les moyens de paiement disponibles, comme les espèces, Bit/Paybox ou la carte bancaire. Le paiement s’effectue directement auprès du chauffeur ; le site ne facture pas le passager.', 'በማስያዣ ቅጹ ውስጥ ያሉ የክፍያ አማራጮች እንደ ጥሬ ገንዘብ፣ Bit/Paybox ወይም የባንክ ካርድ ይታያሉ። ክፍያው በቀጥታ ለአሽከርካሪው ይፈጸማል፤ ድረ-ገጹ ከተሳፋሪው ክፍያ አያስከፍልም።']
    ,'המערכת מחשבת ומציגה פרטי מחיר למסלול לפני שליחת ההזמנה. המחיר שמוצג הוא אומדן; בדקו את הפרטים הסופיים לפני אישור הנסיעה.': ['Перед отправкой заказа система рассчитывает и показывает стоимость маршрута. Указанная цена является предварительной; проверьте окончательные сведения перед подтверждением поездки.', 'Avant l’envoi de la réservation, le système calcule et affiche le prix estimé de l’itinéraire. Vérifiez le montant final avant de confirmer le trajet.', 'ማስያዣውን ከመላክዎ በፊት ስርዓቱ የመንገዱን የዋጋ ዝርዝር ያስላል እና ያሳያል። የሚታየው ዋጋ ግምታዊ ነው፤ ጉዞውን ከማረጋገጥዎ በፊት የመጨረሻውን ዝርዝር ይመልከቱ።']
    ,'כן. בטופס ניתן לציין מספר נוסעים, כמות מזוודות, מספר טיסה והערות לנהג. יש למלא רק את הפרטים הרלוונטיים להזמנה.': ['Да. В форме можно указать число пассажиров и чемоданов, номер рейса и примечания водителю. Заполняйте только сведения, необходимые для заказа.', 'Oui. Vous pouvez indiquer le nombre de passagers et de bagages, le numéro de vol et des remarques pour le chauffeur. Saisissez uniquement les informations utiles à la réservation.', 'አዎ። በቅጹ ውስጥ የተሳፋሪዎችን እና ሻንጣዎችን ብዛት፣ የበረራ ቁጥር እና ለአሽከርካሪው ማስታወሻ ማስገባት ይችላሉ። ለማስያዣው አስፈላጊ የሆኑትን ብቻ ይሙሉ።']
    ,'כן. בשלב בחירת מועד הנסיעה ניתן להזין תאריך ושעה, ולאחר מכן להמשיך למילוי פרטי הנוסעים והנסיעה.': ['Да. На этапе выбора времени укажите дату и время, затем заполните сведения о пассажирах и поездке.', 'Oui. À l’étape du choix de l’horaire, saisissez la date et l’heure, puis renseignez les détails du passager et du trajet.', 'አዎ። የጉዞ ጊዜን በሚመርጡበት ደረጃ ቀን እና ሰዓት ያስገቡ፣ ከዚያ የተሳፋሪ እና የጉዞ ዝርዝሮችን ይሙሉ።']
    ,'לאחר התחברות אפשר לפתוח את פרופיל הנוסע ולעבור בין פרטי החשבון, הגדרות, התראות והיסטוריית נסיעות.': ['После входа откройте профиль пассажира, чтобы просмотреть данные аккаунта, настройки, уведомления и историю поездок.', 'Après connexion, ouvrez le profil passager pour consulter les informations du compte, les paramètres, les notifications et l’historique des trajets.', 'ከገቡ በኋላ የተሳፋሪውን መገለጫ ከፍተው የመለያ ዝርዝሮችን፣ ቅንብሮችን፣ ማሳወቂያዎችን እና የጉዞ ታሪክን ይመልከቱ።']
    ,'מה לעשות אם פרטי ההזמנה לא מופיעים?': ['Что делать, если данные заказа не отображаются?', 'Que faire si les détails de la réservation ne s’affichent pas ?', 'የማስያዣ ዝርዝሮቹ ካልታዩ ምን ማድረግ አለብኝ?']
    ,'ממלאים את נקודת האיסוף והיעד, בוחרים מועד ומוסיפים את פרטי הנוסעים. לאחר בדיקת פרטי המחיר אפשר לשלוח את בקשת הנסיעה.': ['Укажите место подачи и пункт назначения, выберите время и добавьте сведения о пассажирах. Проверьте стоимость и отправьте запрос на поездку.', 'Indiquez le lieu de départ et la destination, choisissez l’horaire et ajoutez les informations des passagers. Vérifiez le prix avant d’envoyer la demande.', 'የመነሻ ቦታን እና መድረሻን ያስገቡ፣ ጊዜ ይምረጡ እና የተሳፋሪ ዝርዝሮችን ያክሉ። የዋጋ ዝርዝሮችን ከመረመሩ በኋላ የጉዞ ጥያቄውን ይላኩ።']
    ,'נכנסים למסך מעקב ההזמנה ומזינים את מספר ההזמנה ואת מספר הטלפון ששימש להזמנה. כשהמידע זמין, יוצגו שם סטטוס הנסיעה ופרטי הנהג.': ['Откройте экран отслеживания и введите номер заказа и телефон, указанный при бронировании. Когда данные будут доступны, отобразятся статус поездки и сведения о водителе.', 'Ouvrez l’écran de suivi et saisissez le numéro de réservation ainsi que le téléphone utilisé. Lorsque les informations seront disponibles, le statut du trajet et les détails du chauffeur s’afficheront.', 'የማስያዣ ክትትል ማያ ገጹን ከፍተው የማስያዣ ቁጥሩን እና በማስያዣው ላይ የተጠቀሙትን ስልክ ያስገቡ። መረጃው ሲገኝ የጉዞ ሁኔታ እና የአሽከርካሪ ዝርዝሮች ይታያሉ።']
    ,'מאמרים עמוקים, צרכנות, סקירות טכנולוגיות על התוספות, היתרונות והמחסומים בדרך ליצירת התניידות עירונית חלקה (Mobility).': ['Подробные статьи, советы потребителям и обзоры технологий, преимуществ и препятствий на пути к удобной городской мобильности.', 'Articles approfondis, conseils aux consommateurs et analyses des technologies, avantages et obstacles à une mobilité urbaine fluide.', 'ስለ ከተማ እንቅስቃሴ ቴክኖሎጂዎች፣ ጥቅሞች እና ተግዳሮቶች የሚያብራሩ ጥልቅ ጽሑፎች፣ የደንበኛ መመሪያዎች እና ግምገማዎች።'],
    'מונית': ['Такси', 'Taxi', 'ታክሲ'],
    'דירוג נסיעה': ['Оценка поездки', 'Évaluation du trajet', 'የጉዞ ደረጃ'],
    'מגזין המוניות': ['Журнал о такси', 'Magazine du taxi', 'የታክሲ መጽሔት'],
    'העמוד לא נמצא': ['Страница не найдена', 'Page introuvable', 'ገጹ አልተገኘም'],
    'שפת הממשק': ['Язык интерфейса', 'Langue de l’interface', 'የበይነገጽ ቋንቋ']
};

const policyMessages: Record<string, readonly [string, string, string, string]> = {
    'טיוטה לעיון ולאישור משפטי': ['Draft for review and legal approval', 'Черновик для проверки и юридического утверждения', 'Projet à examiner et à faire approuver juridiquement', 'ለግምገማ እና ለሕጋዊ ማጽደቅ የተዘጋጀ ረቂቅ'],
    'פרטיות נוסעים': ['Passenger privacy', 'Конфиденциальность пассажиров', 'Confidentialité des passagers', 'የተሳፋሪዎች ግላዊነት'],
    'מידע ראשוני על הפרטים שהממשק מבקש לצורך הזמנה, התחברות ושימוש בשירות.': ['Initial information about the details requested by the interface for booking, sign-in, and use of the service.', 'Первичная информация о данных, которые интерфейс запрашивает для заказа, входа и использования сервиса.', 'Informations préliminaires sur les données demandées par l’interface pour réserver, se connecter et utiliser le service.', 'ለማስያዝ፣ ለመግባት እና አገልግሎቱን ለመጠቀም በበይነገጹ ስለሚጠየቁ ዝርዝሮች የመጀመሪያ መረጃ።'],
    'חשוב: זו אינה מדיניות מאושרת': ['Important: this is not an approved policy', 'Важно: эта политика не утверждена', 'Important : cette politique n’est pas approuvée', 'አስፈላጊ፦ ይህ የጸደቀ መመሪያ አይደለም'],
    'הטקסט הוא טיוטה שנבנתה לפי המידע הגלוי בממשק בלבד. יש לאמת ולהשלים את הפרטים מול מפעיל השירות וייעוץ משפטי לפני פרסום או הסתמכות עליו.': ['This is a draft based only on information visible in the interface. The service operator and legal counsel must verify and complete it before publication or reliance.', 'Этот черновик составлен только на основании информации, видимой в интерфейсе. Перед публикацией или использованием оператор сервиса и юрист должны проверить и дополнить его.', 'Ce texte est un projet fondé uniquement sur les informations visibles dans l’interface. L’exploitant du service et un conseiller juridique doivent le vérifier et le compléter avant toute publication ou utilisation.', 'ይህ ረቂቅ በበይነገጹ ላይ በሚታየው መረጃ ብቻ የተዘጋጀ ነው። ከመታተሙ ወይም ከመጠቀሙ በፊት የአገልግሎቱ አስተዳዳሪ እና የሕግ አማካሪ ማረጋገጥና ማሟላት አለባቸው።'],
    'איזה מידע הממשק עשוי לעבד?': ['What information may the interface process?', 'Какие данные может обрабатывать интерфейс?', 'Quelles informations l’interface peut-elle traiter ?', 'በበይነገጹ ምን መረጃ ሊሰራ ይችላል?'],
    'פרטי נוסע וחשבון': ['Passenger and account details', 'Данные пассажира и аккаунта', 'Informations du passager et du compte', 'የተሳፋሪ እና የመለያ ዝርዝሮች'],
    'שם, מספר טלפון, פרטי פרופיל וקוד אימות חד-פעמי בתהליך הכניסה. פרטי טלפון, פרופיל ואסימון התחברות נשמרים גם בדפדפן כדי לאפשר שימוש חוזר בפרטים.': ['Name, phone number, profile details, and a one-time verification code during sign-in. Phone, profile, and sign-in token details are also stored in the browser to allow reuse.', 'Имя, номер телефона, данные профиля и одноразовый код подтверждения при входе. Данные телефона и профиля, а также токен входа сохраняются в браузере для повторного использования.', 'Nom, numéro de téléphone, informations du profil et code de vérification à usage unique lors de la connexion. Les informations de téléphone et de profil ainsi que le jeton de connexion sont également enregistrés dans le navigateur pour être réutilisés.', 'በመግቢያ ሂደት ውስጥ ስም፣ ስልክ ቁጥር፣ የመገለጫ ዝርዝሮች እና የአንድ ጊዜ ማረጋገጫ ኮድ። ስልክ፣ መገለጫ እና የመግቢያ ቶከን ዝርዝሮች እንደገና ለመጠቀም በአሳሹ ውስጥ ይቀመጣሉ።'],
    'פרטי נסיעה ומיקום': ['Ride and location details', 'Данные о поездке и местоположении', 'Détails du trajet et de la localisation', 'የጉዞ እና የአካባቢ ዝርዝሮች'],
    'כתובות איסוף ויעד, קואורדינטות שנבחרו או התקבלו ממיקום המכשיר, מועד הנסיעה, הערות, מספר נוסעים ומטען, מספר טיסה ואמצעי תשלום שנבחר.': ['Pickup and destination addresses, coordinates selected or obtained from device location, ride time, notes, passenger and luggage counts, flight number, and selected payment method.', 'Адреса подачи и назначения, выбранные координаты или данные геолокации устройства, время поездки, примечания, количество пассажиров и багажа, номер рейса и выбранный способ оплаты.', 'Adresses de prise en charge et de destination, coordonnées choisies ou obtenues depuis la localisation de l’appareil, horaire, remarques, nombre de passagers et de bagages, numéro de vol et mode de paiement choisi.', 'የመነሻ እና የመድረሻ አድራሻዎች፣ የተመረጡ ወይም ከመሣሪያው አካባቢ የተገኙ መጋጠሚያዎች፣ የጉዞ ጊዜ፣ ማስታወሻዎች፣ የተሳፋሪዎችና የሻንጣዎች ብዛት፣ የበረራ ቁጥር እና የተመረጠ የክፍያ ዘዴ።'],
    'מידע על השירות': ['Service information', 'Информация о сервисе', 'Informations sur le service', 'የአገልግሎት መረጃ'],
    'בקשות להצעת מחיר וליצירת הזמנה, מזהה וסטטוס הזמנה, היסטוריית נסיעות, ודירוג או משוב שנשלחו דרך הממשק.': ['Requests for quotes and bookings, booking ID and status, ride history, and ratings or feedback submitted through the interface.', 'Запросы цены и создание заказа, идентификатор и статус заказа, история поездок, а также оценки и отзывы, отправленные через интерфейс.', 'Demandes de devis et de réservation, identifiant et statut de réservation, historique des trajets, évaluations et commentaires envoyés via l’interface.', 'የዋጋ ጥያቄዎችና የማስያዣ ጥያቄዎች፣ የማስያዣ መለያ እና ሁኔታ፣ የጉዞ ታሪክ፣ እንዲሁም በበይነገጹ የተላኩ ደረጃዎች ወይም አስተያየቶች።'],
    'לשם מה נדרש המידע?': ['Why is this information needed?', 'Для чего нужны эти данные?', 'Pourquoi ces informations sont-elles nécessaires ?', 'ይህ መረጃ ለምን ያስፈልጋል?'],
    'אימות מספר הטלפון וניהול פרטי פרופיל הנוסע.': ['Verifying the phone number and managing the passenger profile.', 'Подтверждение номера телефона и управление профилем пассажира.', 'Vérifier le numéro de téléphone et gérer le profil passager.', 'የስልክ ቁጥሩን ማረጋገጥ እና የተሳፋሪ መገለጫን ማስተዳደር።'],
    'חישוב מחיר, שליחת בקשת נסיעה, תיאום ועדכון סטטוס ההזמנה.': ['Calculating the price, submitting a ride request, coordinating, and updating the booking status.', 'Расчёт цены, отправка запроса на поездку, координация и обновление статуса заказа.', 'Calculer le prix, envoyer une demande de trajet, coordonner et mettre à jour le statut de la réservation.', 'ዋጋን ማስላት፣ የጉዞ ጥያቄ መላክ፣ ማስተባበር እና የማስያዣ ሁኔታን ማዘመን።'],
    'הצגת היסטוריית נסיעות וקבלת דירוג או משוב, כאשר נעשה בהם שימוש.': ['Displaying ride history and receiving ratings or feedback when those features are used.', 'Отображение истории поездок и получение оценок или отзывов при использовании этих функций.', 'Afficher l’historique des trajets et recueillir des évaluations ou commentaires lorsque ces fonctions sont utilisées.', 'የጉዞ ታሪክን ማሳየት እና እነዚህ ባህሪያት ሲጠቀሙ ደረጃ ወይም አስተያየት መቀበል።'],
    'מיקום ושירותים חיצוניים': ['Location and external services', 'Местоположение и внешние сервисы', 'Localisation et services externes', 'አካባቢ እና ውጫዊ አገልግሎቶች'],
    'בטופס ההזמנה ניתן לבחור כתובות ולהשתמש בפעולת איתור המיקום הנוכחי. בעת בחירת כתובת נעשה שימוש בשירות Google Maps/Places כפי שמוטמע בממשק. יש לאמת אילו נתונים מועברים לספקי המפות, לשרת המערכת ולספקי הודעות או תשלומים, ולפרט זאת במדיניות המאושרת.': ['The booking form lets you select addresses and use the current-location feature. Address selection uses the Google Maps/Places service integrated into the interface. Verify which data is sent to map providers, the system server, and messaging or payment providers, and describe this in the approved policy.', 'В форме заказа можно выбрать адреса и определить текущее местоположение. При выборе адреса используется интегрированный в интерфейс сервис Google Maps/Places. Необходимо проверить, какие данные передаются картографическим сервисам, серверу системы и поставщикам сообщений или платежей, и указать это в утверждённой политике.', 'Le formulaire permet de choisir des adresses et d’utiliser la localisation actuelle. Le choix d’une adresse utilise le service Google Maps/Places intégré à l’interface. Il faut vérifier quelles données sont transmises aux fournisseurs de cartes, au serveur et aux prestataires de messagerie ou de paiement, puis les préciser dans la politique approuvée.', 'የማስያዣ ቅጹ አድራሻዎችን እንዲመርጡ እና የአሁኑን አካባቢ እንዲያውቁ ያስችላል። አድራሻ ሲመርጡ በበይነገጹ የተዋሃደው Google Maps/Places አገልግሎት ይጠቀማል። ወደ ካርታ አቅራቢዎች፣ የስርዓቱ አገልጋይ እና የመልዕክት ወይም የክፍያ አቅራቢዎች ምን መረጃ እንደሚተላለፍ ያረጋግጡ እና በጸደቀው መመሪያ ውስጥ ይግለጹ።'],
    'שמירה, גישה ובקשות בנושא מידע': ['Storage, access, and data requests', 'Хранение, доступ и запросы о данных', 'Conservation, accès et demandes concernant les données', 'ማከማቻ፣ መዳረሻ እና የመረጃ ጥያቄዎች'],
    'פרטי טלפון, פרופיל ואסימון התחברות נשמרים בדפדפן של המכשיר. הממשק שולח בקשות הקשורות לחשבון ולהזמנות לשרת השירות; מהקוד של הממשק לבדו אי אפשר לקבוע את תקופת השמירה בשרת, הרשאות הגישה, אופן המחיקה או הליך הטיפול בבקשות נוסעים.': ['Phone, profile, and sign-in token details are stored in the device browser. The interface sends account and booking requests to the service server; the interface code alone cannot establish server retention periods, access permissions, deletion methods, or procedures for handling passenger requests.', 'Данные телефона, профиля и токен входа хранятся в браузере устройства. Интерфейс отправляет запросы аккаунта и заказов на сервер сервиса; по одному лишь коду интерфейса нельзя определить сроки хранения на сервере, права доступа, порядок удаления или обработку запросов пассажиров.', 'Les informations de téléphone, de profil et le jeton de connexion sont enregistrés dans le navigateur de l’appareil. L’interface envoie les demandes liées au compte et aux réservations au serveur ; son code seul ne permet pas de déterminer la durée de conservation, les droits d’accès, les modalités de suppression ni le traitement des demandes des passagers.', 'የስልክ፣ የመገለጫ እና የመግቢያ ቶከን ዝርዝሮች በመሣሪያው አሳሽ ውስጥ ይቀመጣሉ። በይነገጹ ከመለያ እና ከማስያዣ ጋር የተያያዙ ጥያቄዎችን ወደ አገልግሎቱ አገልጋይ ይልካል፤ ከበይነገጹ ኮድ ብቻ በአገልጋዩ የማከማቻ ጊዜ፣ የመዳረሻ ፈቃዶች፣ የማጥፋት ዘዴ ወይም የተሳፋሪ ጥያቄዎች አያያዝ መወሰን አይቻልም።'],
    'להשלמה לפני פרסום': ['To be completed before publication', 'Необходимо дополнить перед публикацией', 'À compléter avant publication', 'ከመታተሙ በፊት መሟላት ያለበት'],
    'שם מפעיל השירות ופרטי קשר לפניות בנושא פרטיות.': ['The service operator’s name and contact details for privacy inquiries.', 'Название оператора сервиса и контактные данные для обращений по вопросам конфиденциальности.', 'Nom de l’exploitant du service et coordonnées pour les demandes relatives à la confidentialité.', 'የአገልግሎቱ አስተዳዳሪ ስም እና ስለ ግላዊነት ለሚቀርቡ ጥያቄዎች የመገኛ መረጃ።'],
    'תקופות שמירה ומחיקה, אופן הטיפול בבקשות נוסעים והגורמים המורשים לגשת למידע.': ['Retention and deletion periods, how passenger requests are handled, and who is authorized to access the information.', 'Сроки хранения и удаления, порядок обработки запросов пассажиров и лица, имеющие право доступа к данным.', 'Durées de conservation et de suppression, traitement des demandes des passagers et personnes autorisées à accéder aux informations.', 'የማከማቻ እና የማጥፋት ጊዜዎች፣ የተሳፋሪ ጥያቄዎች አያያዝ እና መረጃውን ለማየት ፈቃድ ያላቸው አካላት።'],
    'רשימת ספקי השירות והמידע שמועבר אליהם, לרבות פרטי נסיעה המועברים לנהג שהוקצה.': ['A list of service providers and the information shared with them, including ride details sent to the assigned driver.', 'Перечень поставщиков услуг и передаваемых им данных, включая сведения о поездке, отправляемые назначенному водителю.', 'Liste des prestataires et des informations qui leur sont transmises, notamment les détails du trajet communiqués au chauffeur attribué.', 'የአገልግሎት አቅራቢዎች ዝርዝር እና የሚተላለፍላቸው መረጃ፣ ለተመደበው አሽከርካሪ የሚላኩ የጉዞ ዝርዝሮችን ጨምሮ።'],
    'בדיקה משפטית של מטרות העיבוד, זכויות הנוסעים, נוסח ההסכמה והדין החל.': ['Legal review of processing purposes, passenger rights, consent wording, and applicable law.', 'Юридическая проверка целей обработки, прав пассажиров, текста согласия и применимого законодательства.', 'Examen juridique des finalités du traitement, des droits des passagers, du texte de consentement et du droit applicable.', 'የመረጃ አጠቃቀም ዓላማዎች፣ የተሳፋሪ መብቶች፣ የፈቃድ ጽሑፍ እና ተፈጻሚ ሕግ ሕጋዊ ግምገማ።'],
    'טיוטה — מועד אישור יתווסף לאחר השלמת הבדיקה.': ['Draft — approval date will be added after review.', 'Черновик — дата утверждения будет добавлена после проверки.', 'Projet — la date d’approbation sera ajoutée après examen.', 'ረቂቅ — ከግምገማው በኋላ የማጽደቂያ ቀን ይጨመራል።'],
    'חזרה': ['Back', 'Назад', 'Retour', 'ተመለስ'],
    'לדף הבית': ['Home', 'Главная', 'Accueil', 'ወደ መነሻ ገጽ']
};

const supplementalLanguageIndex: Partial<Record<PassengerLanguage, number>> = {
    ru: 0,
    fr: 1,
    am: 2
};

const policyLanguageIndex: Partial<Record<PassengerLanguage, number>> = {
    en: 0,
    ru: 1,
    fr: 2,
    am: 3
};

interface PassengerI18nContextValue {
    language: PassengerLanguage;
    direction: 'rtl' | 'ltr';
    locale: string;
    setLanguage: (language: PassengerLanguage) => void;
    t: (hebrewSource: string) => string;
}

const PassengerI18nContext = createContext<PassengerI18nContextValue | null>(null);

const getInitialLanguage = (): PassengerLanguage => {
    const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return PASSENGER_LANGUAGES.includes(stored as PassengerLanguage) ? stored as PassengerLanguage : 'he';
};

export const PassengerI18nProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
    const [language, setLanguageState] = useState<PassengerLanguage>(getInitialLanguage);

    useEffect(() => {
        document.documentElement.lang = language;
        document.documentElement.dir = language === 'he' ? 'rtl' : 'ltr';
        localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    }, [language]);

    const value = useMemo<PassengerI18nContextValue>(() => ({
        language,
        direction: language === 'he' ? 'rtl' : 'ltr',
        locale: ({ he: 'he-IL', en: 'en-US', ru: 'ru-RU', fr: 'fr-FR', am: 'am-ET' })[language],
        setLanguage: setLanguageState,
        t: (source: string) => {
            if (language === 'he') return source;
            const supplementalIndex = supplementalLanguageIndex[language];
            const policyIndex = policyLanguageIndex[language];
            return messages[language][source]
                || (policyIndex === undefined ? undefined : policyMessages[source]?.[policyIndex])
                || (supplementalIndex === undefined ? undefined : supplementalMessages[source]?.[supplementalIndex])
                || messages.en[source]
                || source;
        }
    }), [language]);

    return <PassengerI18nContext.Provider value={value}>{children}</PassengerI18nContext.Provider>;
};

export const usePassengerI18n = (): PassengerI18nContextValue => {
    const context = useContext(PassengerI18nContext);
    if (!context) throw new Error('usePassengerI18n must be used within PassengerI18nProvider');
    return context;
};

export const useOptionalPassengerI18n = (): PassengerI18nContextValue | null =>
    useContext(PassengerI18nContext);
