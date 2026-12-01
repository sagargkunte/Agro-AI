import React, { createContext, useContext, useState, useEffect } from 'react';
import en from '../i18n/locales/en.json';
import kn from '../i18n/locales/kn.json';
import { useAuth } from './AuthContext';

// All 22 Constitutionally Scheduled Indian Languages + English (fallback to en.json for any untranslated keys)
const LOCALES = {
  en: { label: 'English', dict: en },
  kn: { label: 'ಕನ್ನಡ (Kannada)', dict: kn },
  hi: {
    label: 'हिन्दी (Hindi)',
    dict: {
      tagline: 'सीधा खेत-से-बाज़ार',
      nav: {
        home: 'होम',
        dashboard: 'डैशबोर्ड',
        marketplace: 'बाज़ार',
        equipment: 'उपकरण',
        market_intel: 'बाज़ार विश्लेषण',
        ai_assistant: 'AI और वॉइस सहायक',
        wallet: 'प्रीपेड वॉलेट',
        transactions: 'लेन-देन',
        rewards: 'रिवॉर्ड पॉइंट्स',
        chat: 'संदेश',
        profile: 'प्रोफ़ाइल',
        admin: 'एडमिन पैनल',
        sign_in: 'लॉग इन',
        register_free: 'मुफ़्त पंजीकरण',
        logout: 'लॉग आउट',
      },
      hero: {
        badge: 'किसानों के लिए 100% मुफ़्त पंजीकरण',
        cta_farmer: 'किसान के रूप में पंजीकरण (मुफ़्त)',
        cta_buyer: 'खरीदार के रूप में जुड़ें',
      },
      farmer: { title: 'किसान डैशबोर्ड', create_listing: 'फ़सल सूची जोड़ें', accept_bid: 'बोली स्वीकार करें', reject_bid: 'अस्वीकार' },
      buyer: { title: 'खरीदार डैशबोर्ड', pay_wallet: 'वॉलेट से भुगतान करें', browse_crops: 'बाज़ार देखें' },
    },
  },
  ta: {
    label: 'தமிழ் (Tamil)',
    dict: {
      nav: { home: 'முகப்பு', dashboard: 'டாஷ்போர்டு', marketplace: 'சந்தை', equipment: 'உபகரணங்கள்', market_intel: 'சந்தை நுண்ணறிவு', ai_assistant: 'AI & குரல் உதவியாளர்', wallet: 'வாலட்', transactions: 'பரிவர்த்தனைகள்', rewards: 'வெகுமதி புள்ளிகள்', sign_in: 'உள்நுழைய', register_free: 'இலவச பதிவு', logout: 'வெளியேறு' },
    },
  },
  te: {
    label: 'తెలుగు (Telugu)',
    dict: {
      nav: { home: 'హోమ్', dashboard: 'డాష్‌బోర్డ్', marketplace: 'మార్కెట్', equipment: 'పరికరాలు', market_intel: 'మార్కెట్ విశ్లేషణ', ai_assistant: 'AI & వాయిస్ అసిస్టెంట్', wallet: 'వాలెట్', transactions: 'లావాదేవీలు', rewards: 'రివార్డ్ పాయింట్లు', sign_in: 'సైన్ ఇన్', register_free: 'ఉచిత నమోదు', logout: 'లాగ్ అవుట్' },
    },
  },
  mr: {
    label: 'मराठी (Marathi)',
    dict: {
      nav: { home: 'मुख्यपृष्ठ', dashboard: 'डॅशबोर्ड', marketplace: 'बाजारपेठ', equipment: 'साधने', market_intel: 'बाजार विश्लेषण', ai_assistant: 'AI आणि व्हॉइस सहाय्यक', wallet: 'वॉलेट', transactions: 'व्यवहार', rewards: 'रिवॉर्ड पॉइंट्स', sign_in: 'साइन इन', register_free: 'मोफत नोंदणी', logout: 'लॉग आउट' },
    },
  },
  bn: {
    label: 'বাংলা (Bengali)',
    dict: {
      nav: { home: 'হোম', dashboard: 'ড্যাশবোর্ড', marketplace: 'বাজার', equipment: 'সরঞ্জাম', market_intel: 'বাজার বিশ্লেষণ', ai_assistant: 'AI ও ভয়েস সহায়ক', wallet: 'ওয়ালেট', transactions: 'লেনদেন', rewards: 'রিওয়ার্ড পয়েন্ট', sign_in: 'সাইন ইন', register_free: 'বিনামূল্যে নিবন্ধন', logout: 'লগ আউট' },
    },
  },
  gu: {
    label: 'ગુજરાતી (Gujarati)',
    dict: {
      nav: { home: 'હોમ', dashboard: 'ડેશબોર્ડ', marketplace: 'બજાર', equipment: 'સાધનો', market_intel: 'બજાર વિશ્લેષણ', ai_assistant: 'AI અને વૉઇસ સહાયક', wallet: 'વોલેટ', transactions: 'વ્યવહારો', rewards: 'રિવોર્ડ પોઇન્ટ્સ', sign_in: 'સાઇન ઇન', register_free: 'મફત નોંધણી', logout: 'લોગ આઉટ' },
    },
  },
  ml: {
    label: 'മലയാളം (Malayalam)',
    dict: {
      nav: { home: 'ഹോം', dashboard: 'ഡാഷ്ബോർഡ്', marketplace: 'മാർക്കറ്റ്', equipment: 'ഉപകരണങ്ങൾ', market_intel: 'മാർക്കറ്റ് വിശകലനം', ai_assistant: 'AI & വോയ്സ് അസിസ്റ്റന്റ്', wallet: 'വാലറ്റ്', transactions: 'ഇടപാടുകൾ', rewards: 'റിവാർഡ് പോയിന്റുകൾ', sign_in: 'സൈൻ ഇൻ', register_free: 'സൗജന്യ രജിസ്ട്രേഷൻ', logout: 'ലോഗ് ഔട്ട്' },
    },
  },
  pa: {
    label: 'ਪੰਜਾਬੀ (Punjabi)',
    dict: {
      nav: { home: 'ਹੋਮ', dashboard: 'ਡੈਸ਼ਬੋਰਡ', marketplace: 'ਮਾਰਕੀਟ', equipment: 'ਸੰਦ', market_intel: 'ਮਾਰਕੀਟ ਵਿਸ਼ਲੇਸ਼ਣ', ai_assistant: 'AI ਅਤੇ ਵੌਇਸ ਸਹਾਇਕ', wallet: 'ਵਾਲਿਟ', transactions: 'ਲੈਣ-ਦੇਣ', rewards: 'ਰਿਵਾਰਡ ਪੁਆਇੰਟ', sign_in: 'ਸਾਈਨ ਇਨ', register_free: 'ਮੁਫ਼ਤ ਰਜਿਸਟ੍ਰੇਸ਼ਨ', logout: 'ਲੌਗ ਆਉਟ' },
    },
  },
  or: { label: 'ଓଡ଼ିଆ (Odia)', dict: {} },
  as: { label: 'অসমীয়া (Assamese)', dict: {} },
  ur: { label: 'اردو (Urdu)', dict: {} },
  ne: { label: 'नेपाली (Nepali)', dict: {} },
  sa: { label: 'संस्कृतम् (Sanskrit)', dict: {} },
  sd: { label: 'سنڌي (Sindhi)', dict: {} },
  ks: { label: 'कॉशुर (Kashmiri)', dict: {} },
  kok: { label: 'कोंकणी (Konkani)', dict: {} },
  mai: { label: 'मैथिली (Maithili)', dict: {} },
  mni: { label: 'মৈতৈলোন্ (Manipuri)', dict: {} },
  doi: { label: 'डोगरी (Dogri)', dict: {} },
  brx: { label: 'बड़ो (Bodo)', dict: {} },
  sat: { label: 'ᱥᱟᱱᱛᱟᱲᱤ (Santali)', dict: {} },
};

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const { user } = useAuth();
  const [language, setLanguage] = useState(
    () => localStorage.getItem('agriconnect_lang') || 'en'
  );

  useEffect(() => {
    if (user?.preferred_language && LOCALES[user.preferred_language]) {
      setLanguage(user.preferred_language);
    }
  }, [user?.preferred_language]);

  const changeLanguage = (lang) => {
    if (LOCALES[lang]) {
      setLanguage(lang);
      localStorage.setItem('agriconnect_lang', lang);
    }
  };

  const t = (path) => {
    const parts = path.split('.');
    let node = LOCALES[language]?.dict || en;
    for (const part of parts) {
      node = node?.[part];
      if (node === undefined) break;
    }
    if (node !== undefined) return node;
    // Fallback to English
    let fallback = en;
    for (const part of parts) {
      fallback = fallback?.[part];
      if (fallback === undefined) return path;
    }
    return fallback;
  };

  return (
    <LanguageContext.Provider
      value={{
        language,
        changeLanguage,
        t,
        availableLanguages: Object.entries(LOCALES).map(([code, meta]) => ({
          code,
          label: meta.label,
        })),
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
