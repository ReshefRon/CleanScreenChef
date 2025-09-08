# CleanScreenChef

CleanScreenChef הוא פרויקט המשלב אפליקציית מובייל עם שרת Backend, שמיועד לבשלנים ביתיים שנמאס להם מלהתמודד עם אתרי מתכונים מלאי פרסומות, פופאפים והפרעות מצב שינה.  
האפליקציה מציגה מתכונים בצורה נקייה וברורה – שלב אחרי שלב, עם אפשרות להקראה קולית ולשליטה מלאה באמצעות פקודות קוליות.

---

## ✨ פיצ’רים
- 📥 **ייבוא מתכונים** – משיכת מתכונים מ־TheMealDB API.
- 🖼️ **תמונות לכל שלב** – יצירת תמונות ייחודיות באמצעות AI.
- 🔊 **הקראה קולית** – קריאת ההוראות בקול (Edge-TTS).
- 🎤 **פקודות קוליות** – שליטה על המעבר בין שלבים ללא מגע.
- 👨‍🍳 **מתכונים אישיים** – יצירת מתכונים ושמירתם לשימוש חוזר.
- 📚 **מאגר משותף** – אפשרות להשתמש במתכונים קיימים של משתמשים אחרים.
- 🎨 **אייקוני רכיבים** – הורדה ושימוש חוזר באייקונים של מרכיבים.

---

## 🛠️ טכנולוגיות
- **Frontend**: React Native (Expo, dev-client)  
- **Backend**: FastAPI (Python)  
- **שירותים חיצוניים**:
  - OpenAI API (טקסט ותמונות)
  - TheMealDB API (מקור מתכונים)
  - Edge-TTS (הקראת טקסט)  
- **שמירה**:
  - קובצי JSON כ־DB (`recipes_db.json`, JSON לכל מתכון)
  - תיקיות סטטיות לתמונות, אודיו ואייקונים

---

## 📂 מבנה הפרויקט
```
CLEANScreENCHEF/
├── backend/
│   ├── auth/             # אימות משתמשים (קובץ JSON)
│   ├── config/           # קונפיגורציה
│   ├── services/         # לוגיקה: כריית נתונים, יצירת תמונות/סאונד, API
│   ├── static/           # אחסון מתכונים ותמונות
│   │   ├── data/         # recipe_db.json + JSON לכל מתכון
│   │   ├── ingredients/  # תמונות רכיבים
│   │   └── recipes/      # תיקיות לכל מתכון (cover, שלבים, אודיו)          
│   ├── server.py         # נקודת הכניסה ל־FastAPI
│   └── requirements.txt
│
└── mobileapp/
    ├── assets/           # תמונות, אייקונים
    ├── components/       # קומפוננטות משותפות (RandomLoader, מודאלים)
    ├── lib/              # פונקציות עזר (אודיו, זיהוי קול…)
    ├── screens/          # מסכים עיקריים
    │   ├── LoginScreen.js
    │   ├── HomeScreen.js
    │   ├── RecipesScreen.js
    │   ├── StepScreen.js
    │   └── MealDBScreen.js
    ├── App.js            # רכיב ראשי
    └── package.json
```

---

## 🚀 התקנה והרצה

### שרת Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # (ב-Windows: .venv\Scripts\activate)
pip install -r requirements.txt

uvicorn server:app --reload --host 0.0.0.0 --port 9000
```

### צד לקוח (שתי אפשרויות)

#### אפשרות א – הרצה עם Expo Go (⚠️ ללא פקודות קוליות)
1. הורד את [Expo Go](https://play.google.com/store/apps/details?id=host.exp.exponent) מחנות Google Play.  
2. בתיקיית הפרונט:
   ```bash
   cd mobileapp
   npm install
   npx expo start
   ```
3. בטרמינל / חלון Metro Bundler יופיע ברקוד QR.  
4. פתח את **Expo Go** בטלפון וסרוק את הברקוד.  
5. האפליקציה תרוץ, אבל **ללא פקודות קוליות** (כי Expo Go לא תומך במודולים Native).

#### אפשרות ב – הרצה עם Expo dev-client (✅ כולל פקודות קוליות)
1. ודא שכבר הרצית פעם אחת `npx expo prebuild`.  
2. בנה והתקן את ה־dev-client על אמולטור/מכשיר:
   ```bash
   npx expo run:android    # לאנדרואיד (אמולטור/מכשיר)
   npx expo run:ios        # ל-iOS (סימולטור/מכשיר, במק בלבד)
   ```
3. לאחר ההתקנה, הרץ:
   ```bash
   npx expo start --dev-client
   ```
4. בחר אמולטור או מכשיר מתוך Metro Bundler.  
5. האפליקציה תרוץ במלואה, כולל **פקודות קוליות**.

---

## 📱 מסכים
- **LoginScreen** – מסך התחברות.  
- **HomeScreen** – מסך פתיחה + מודאלים (הגדרות, אודות).  
- **RecipesScreen** – רשימת מתכונים זמינים.  
- **StepScreen** – מתכון מוצג שלב אחר שלב, כולל הקראה ושליטה קולית.  
- **MealDBScreen** – ייבוא מתכון חדש מ־TheMealDB.  

---

## 🖼️ צילומי מסך

### מסך התחברות
![LoginScreen](LoginScreen.png)

### מסך בית
![HomeScreen](HomeScreen.png)

### חלון הגדרות
![SettingsModal](SettingsModal.png)

### חלון אודות
![AboutModal](AbotModal.png)

### רשימת מתכונים
![RecipeScreen](RecipeScreen.jpg)

### מסך שלבים
![StepScreen](StepScreen.jpg)

---

## 🗺️ Roadmap
- [ ] הוספת התחברות עם Google OAuth  
- [ ] תמיכה במקורות מתכונים נוספים  
- [ ] זיהוי תמונה (צילום דף מתכון → מתכון מובנה)  
- [ ] העלאת ה־Backend ל־Render / Railway  

---

## 🙌 קרדיטים
- [TheMealDB](https://www.themealdb.com/)  
- [OpenAI](https://platform.openai.com/)  
- [Edge-TTS](https://learn.microsoft.com/en-us/azure/cognitive-services/speech-service/)  

