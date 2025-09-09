# CleanScreenChef

CleanScreenChef is a mobile + backend project designed for home cooks who are tired of cluttered recipe websites full of ads, popups, and sleep-mode interruptions.  
The app provides a clean, visual cooking experience: recipes are displayed step by step, each step can be narrated with TTS, and navigation is possible entirely hands-free via voice commands.

---

## ✨ Features
- 📥 **Recipe Import** – fetch recipes from TheMealDB API.
- 🖼️ **AI Step Images** – generate unique illustrations for each cooking step.
- 🔊 **Text-to-Speech Narration** – listen to step instructions (Edge-TTS).
- 🎤 **Voice Commands** – control step navigation hands-free.
- 👨‍🍳 **User Recipes** – create and save personal recipes.
- 📚 **Shared Recipe Database** – browse and use recipes created by others.
- 🎨 **Ingredient Icons** – automatically fetched icons, reused across recipes.

---

## 🛠️ Tech Stack
- **Frontend**: React Native (Expo, dev-client)
- **Backend**: FastAPI (Python)
- **APIs & AI**:
  - OpenAI API (text + image generation)
  - TheMealDB API (recipe source)
  - Edge-TTS (speech synthesis)
- **Storage**:
  - JSON database (`recipes_db.json`, per-recipe JSONs)
  - Static folders for images, audio, and ingredient icons

---

## 📂 Project Structure
```
CLEANScreENCHEF/
├── backend/
│   ├── auth/             # User authentication (JSON-based)
│   ├── config/           # Config utilities
│   ├── services/         # Data mining, image/audio generation, API fetching
│   ├── static/           # Persistent storage
│   │   ├── data/         # recipes_db.json + per-recipe JSONs
│   │   ├── ingredients/  # Ingredient icons
│   │   └── recipes/      # Per-recipe folders (cover, step images, audio)          
│   ├── server.py         # FastAPI entry point
│   └── requirements.txt
│
└── mobileapp/
    ├── assets/           # Images, icons, helpers
    ├── components/       # Shared UI components (RandomLoader, Modals…)
    ├── lib/              # Utilities (audio, voice, etc.)
    ├── screens/          # App screens
    │   ├── LoginScreen.js
    │   ├── HomeScreen.js
    │   ├── RecipesScreen.js
    │   ├── StepScreen.js
    │   └── MealDBScreen.js
    ├── App.js            # Root component
    └── package.json
```

---
## 🗺️ Architecture Flowchart
![Flowchart](README/flowchart.jpg)


## 🚀 Installation & Run

### Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # (Windows: .venv\Scripts\activate)
pip install -r requirements.txt

uvicorn server:app --reload --host 0.0.0.0 --port 9000
```

### Frontend (two options)

#### Option A – Run with Expo Go (⚠️ no voice commands support)
1. Install [Expo Go](https://play.google.com/store/apps/details?id=host.exp.exponent) from Google Play on your phone.  
2. Start the frontend in your terminal:
   ```bash
   cd mobileapp
   npm install
   npx expo start
   ```
3. A QR code will appear in the terminal/Metro Bundler window.  
4. Open **Expo Go** on your phone and scan the QR code.  
5. The app will run, but **voice command features will not be available**.

#### Option B – Run with Expo dev-client (✅ includes voice commands)
1. Make sure you have already run `npx expo prebuild` at least once.  
2. Build the custom dev-client:
   ```bash
   npx expo run:android    # for Android Emulator or device
   npx expo run:ios        # for iOS Simulator or device (Mac only)
   ```
   This installs the client on your emulator/device.  
3. Start the app with:
   ```bash
   npx expo start --dev-client
   ```
4. Select your emulator or device from the Metro Bundler.  
5. The app will run with **full functionality**, including **voice commands**.

---

## 📱 Screens
- **LoginScreen** – user authentication.
- **HomeScreen** – entry point + settings/about modals.
- **RecipesScreen** – list of available recipes.
- **StepScreen** – recipe presentation with TTS and voice commands.
- **MealDBScreen** – import recipes from TheMealDB.

---

## 🖼️ Screenshots

### Login Screen
![LoginScreen](README/LoginScreen.png)

### Home Screen
![HomeScreen](README/HomeScreen.png)

### Settings Modal
![SettingsModal](README/SettingsModal.png)

### About Modal
![AboutModal](README/AbotModal.png)

### Recipes List
![RecipeScreen](README/RecipeScreen.jpg)

### Step Screen
![StepScreen](README/StepScreen.jpg)

---

## 🗺️ Roadmap
- [ ] Add Google OAuth login
- [ ] Support more external recipe APIs
- [ ] Image Recognition (scan book/page into structured recipe)
- [ ] Backend deployment (Render/Railway)

---

## 🙌 Credits
- [TheMealDB](https://www.themealdb.com/)
- [OpenAI](https://platform.openai.com/)
- [Edge-TTS](https://learn.microsoft.com/en-us/azure/cognitive-services/speech-service/)

---