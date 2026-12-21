// English or Hindi (हिंदी). Only the parts that help most are in Hindi: menus, the home page,
// the guide, the questions in each form, the result summaries and the bill check. Technical words
// people already use (AC, kWh, unit, ₹) stay as they are. Anything not listed shows in English.
import { useEffect, useState } from 'react'
import { getPrefs, setPrefs } from './prefs.js'

const HI = {
  // menus
  'Home': 'होम', 'Forecast next days': 'आने वाले दिनों का अनुमान', 'Check my bill': 'मेरा बिल जाँचें',
  'Plan a building': 'नई इमारत की योजना', 'Appliances': 'उपकरण', 'History': 'इतिहास', 'Profile': 'प्रोफ़ाइल',
  'Settings': 'सेटिंग्स', 'Admin': 'एडमिन', 'Sign out': 'साइन आउट', 'Forecast': 'अनुमान', 'My bill': 'मेरा बिल',
  'More': 'और', 'Light mode': 'लाइट मोड', 'Dark mode': 'डार्क मोड', 'Deleted after 24 hours': '24 घंटे बाद मिट जाएगा',
  'Language': 'भाषा', 'Switch to light mode': 'लाइट मोड', 'Switch to dark mode': 'डार्क मोड',
  // home
  'Good morning': 'सुप्रभात', 'Good afternoon': 'नमस्कार', 'Good evening': 'शुभ संध्या',
  'What would you like to do?': 'आप क्या करना चाहेंगे?', 'Each takes about a minute': 'हर काम में लगभग एक मिनट लगता है',
  'See the next days’ electricity use': 'आने वाले दिनों में बिजली की खपत देखें',
  'For a building already in use: units for each day, the busiest day, and the cost.': 'चालू इमारत के लिए: हर दिन के यूनिट, सबसे ज़्यादा खपत वाला दिन, और खर्च।',
  'building type, size and city. A bill makes it much closer.': 'इमारत का प्रकार, आकार और शहर। बिल हो तो अनुमान और सटीक होता है।',
  'Check if my bill is normal': 'देखें, मेरा बिल सामान्य है या नहीं',
  'Compare your bill with real homes or buildings like yours.': 'अपने बिल की तुलना अपने जैसे असली घरों या इमारतों से करें।',
  'the units and dates printed on the bill.': 'बिल पर छपे यूनिट और तारीख़ें।',
  'Estimate a new building’s yearly use': 'नई इमारत की सालाना खपत का अनुमान',
  'For a building you’re planning: units for each month of a year.': 'जो इमारत अभी बननी है: साल के हर महीने के यूनिट।',
  'building type, size and city.': 'इमारत का प्रकार, आकार और शहर।',
  'Work it out from my appliances': 'अपने उपकरणों से हिसाब लगाएँ',
  'Pick ACs, fans, a fridge and more. See which star rating saves more.': 'AC, पंखे, फ्रिज वगैरह चुनें। देखें कौन-सी स्टार रेटिंग ज़्यादा बचत करती है।',
  'what will run, and for how long.': 'क्या-क्या चलेगा, और कितनी देर।',
  'You’ll need:': 'ज़रूरत होगी:',
  'Not sure which one? Answer two questions': 'तय नहीं कर पा रहे? दो सवालों के जवाब दें',
  'Is the building already in use?': 'क्या इमारत अभी इस्तेमाल में है?', 'Yes, it’s in use': 'हाँ, इस्तेमाल में है',
  'No, I’m planning it': 'नहीं, अभी बननी है', 'What do you want to know?': 'आप क्या जानना चाहते हैं?',
  'Whether my bill is normal': 'मेरा बिल सामान्य है या नहीं', 'How much it will use in the coming days': 'आने वाले दिनों में कितनी बिजली लगेगी',
  'Do you know which appliances it will have?': 'क्या आपको पता है उसमें कौन-से उपकरण होंगे?', 'Yes, roughly': 'हाँ, लगभग', 'Not yet': 'अभी नहीं',
  'Try this': 'इसे आज़माएँ', 'Recent': 'हाल के', 'See all': 'सब देखें', 'No forecasts yet': 'अभी कोई अनुमान नहीं',
  'Your forecasts and plans will appear here, so you can come back to them any time.': 'आपके अनुमान और योजनाएँ यहाँ दिखेंगी, ताकि आप कभी भी वापस देख सकें।',
  'How it works': 'यह कैसे काम करता है', 'How it works (1 minute)': 'यह कैसे काम करता है (1 मिनट)',
  'Try an example': 'एक उदाहरण आज़माएँ', 'One click, real model, live weather': 'एक क्लिक, असली मॉडल, आज का मौसम',
  'Tip: on most electricity bills, “units consumed” means kWh. One unit is one kWh.': 'सुझाव: ज़्यादातर बिजली बिलों पर “यूनिट खपत” का मतलब kWh है। 1 यूनिट = 1 kWh।',
  // demo
  'You’re trying the demo.': 'आप डेमो आज़मा रहे हैं।',
  'Everything works, but nothing is kept: it’s deleted when you sign out or after 24 hours.': 'सब कुछ काम करता है, पर कुछ सहेजा नहीं जाता: साइन आउट करने पर या 24 घंटे बाद सब मिट जाता है।',
  'Create a free account': 'मुफ़्त खाता बनाएँ', 'Leave the demo': 'डेमो छोड़ें', 'Try the demo, no sign-up': 'डेमो आज़माएँ, साइन-अप की ज़रूरत नहीं',
  'Opening the demo…': 'डेमो खुल रहा है…', 'Sign in': 'साइन इन', 'Create free account': 'मुफ़्त खाता बनाएँ', 'Privacy': 'गोपनीयता',
  // forecast steps
  'Building': 'इमारत', 'Place': 'जगह', 'Days': 'दिन', 'Your usage': 'आपकी खपत',
  'Forecast the next days': 'आने वाले दिनों का अनुमान',
  'Four quick questions about a building that’s already in use. You’ll see how many units (kWh) it will use each day, the busiest day, and the cost if you add your rate.':
    'चालू इमारत के बारे में चार छोटे सवाल। आप देखेंगे कि हर दिन कितने यूनिट (kWh) लगेंगे, सबसे ज़्यादा खपत किस दिन होगी, और रेट डालने पर खर्च कितना होगा।',
  'What kind of building is it?': 'यह किस तरह की इमारत है?',
  'Different buildings use electricity differently: a hostel peaks at night, an office in the afternoon.': 'हर इमारत अलग तरह से बिजली खर्च करती है: हॉस्टल में रात को सबसे ज़्यादा, दफ़्तर में दोपहर को।',
  'How big is it?': 'यह कितनी बड़ी है?', 'Floor area': 'फ़र्श का क्षेत्रफल', 'All floors added together.': 'सभी मंज़िलें मिलाकर।',
  'More details (optional)': 'और जानकारी (वैकल्पिक)', 'Which city or town is it in?': 'यह किस शहर या कस्बे में है?',
  'We look up the weather forecast for every day there, automatically. Hot days mean more fans and AC.': 'हम वहाँ के हर दिन का मौसम अपने-आप देख लेते हैं। गर्म दिनों में पंखे और AC ज़्यादा चलते हैं।',
  'Which days do you want to see?': 'आप कौन-से दिन देखना चाहते हैं?', 'The next 7 days': 'अगले 7 दिन', 'The next 14 days': 'अगले 14 दिन', 'Other dates': 'दूसरी तारीख़ें',
  'Do you know how much it used recently?': 'क्या आपको पता है हाल में कितनी बिजली लगी?',
  'Optional, but it helps the most. Every building is run differently, and your own numbers tell us how yours is run.': 'यह ज़रूरी नहीं, पर सबसे ज़्यादा मदद करता है। हर इमारत अलग तरह से चलती है, और आपके अपने आँकड़े बताते हैं कि आपकी कैसे चलती है।',
  'I have last month’s bill': 'मेरे पास पिछले महीने का बिल है', 'Two numbers from the bill. About 4 times closer.': 'बिल से दो संख्याएँ। अनुमान लगभग 4 गुना सटीक।',
  'I have daily meter readings': 'मेरे पास रोज़ की मीटर रीडिंग है', '2 to 4 weeks of daily units. The closest.': '2 से 4 हफ़्तों के रोज़ के यूनिट। सबसे सटीक।',
  'No, skip this': 'नहीं, इसे छोड़ें', 'You’ll get the typical use for buildings like yours.': 'आपको अपने जैसी इमारतों की सामान्य खपत मिलेगी।',
  'Continue': 'आगे बढ़ें', 'Back': 'पीछे', 'Show my forecast': 'मेरा अनुमान दिखाएँ', 'Change inputs': 'जानकारी बदलें',
  'Units used (kWh)': 'खर्च हुए यूनिट (kWh)', 'Ready:': 'तैयार:',
  // plan
  'Plan a new building': 'नई इमारत की योजना',
  'Opening a shop, school, gym or office? Answer two questions and see how many units (kWh) it would use each month of a year, before it exists.':
    'दुकान, स्कूल, जिम या दफ़्तर खोल रहे हैं? दो सवालों के जवाब दें और बनने से पहले ही देखें कि साल के हर महीने कितने यूनिट (kWh) लगेंगे।',
  'What will you build?': 'आप क्या बनाएँगे?', 'How big will it be?': 'यह कितनी बड़ी होगी?', 'Which city or town?': 'कौन-सा शहर या कस्बा?',
  'Show the yearly estimate': 'सालाना अनुमान दिखाएँ', 'Planned floor area': 'योजना के अनुसार फ़र्श का क्षेत्रफल',
  // bill check
  'Is my bill normal?': 'क्या मेरा बिल सामान्य है?',
  'Type in two numbers from your electricity bill. We compare it with real buildings like yours and suggest what might explain a high bill. It takes about a minute.':
    'अपने बिजली बिल से दो संख्याएँ भरें। हम उसकी तुलना आपके जैसे असली घरों और इमारतों से करेंगे, और बताएँगे कि बिल ज़्यादा क्यों हो सकता है। इसमें लगभग एक मिनट लगता है।',
  'What is the bill for?': 'यह बिल किसका है?', 'A home': 'घर', 'House or flat': 'मकान या फ़्लैट', 'Another building': 'कोई और इमारत',
  'Shop, office, school, hostel…': 'दुकान, दफ़्तर, स्कूल, हॉस्टल…', 'Which of these does the home have?': 'घर में इनमें से क्या-क्या है?',
  'They change what “normal” is.': 'इनसे “सामान्य” का पैमाना बदल जाता है।', 'An air conditioner (AC)': 'एयर कंडीशनर (AC)',
  'A geyser (water heater)': 'गीज़र (पानी गरम करने वाला)', 'What does the bill say?': 'बिल में क्या लिखा है?',
  'From': 'से', 'To': 'तक', 'Quick:': 'झटपट चुनें:', 'Last month': 'पिछला महीना', 'Last 2 months': 'पिछले 2 महीने',
  'Amount to pay in ₹': 'भुगतान राशि (₹)', '(optional)': '(वैकल्पिक)', 'We use it only to show what you pay per unit.': 'इससे हम सिर्फ़ यह दिखाते हैं कि आप प्रति यूनिट कितना देते हैं।',
  'Compare with your appliances?': 'अपने उपकरणों से तुलना करें?', 'Check another bill': 'दूसरा बिल जाँचें', 'Checking…': 'जाँच हो रही है…',
  'Building type': 'इमारत का प्रकार',
  'We use a whole year of real weather from there, fetched automatically. Hot months mean more fans and AC.': 'हम वहाँ के पूरे साल का असली मौसम अपने-आप ले लेते हैं। गर्म महीनों में पंखे और AC ज़्यादा चलते हैं।',
  'Don’t know the floor area? Work it out': 'क्षेत्रफल नहीं पता? ऐसे निकालें',
  'Know your building’s electricity before the bill arrives': 'बिल आने से पहले जानें, आपकी इमारत कितनी बिजली खर्च करेगी',
  'Daily forecasts for schools, offices, shops and other buildings, using live weather for your city. Planning a new building? Get a yearly estimate too.': 'स्कूल, दफ़्तर, दुकान और दूसरी इमारतों के लिए रोज़ का अनुमान, आपके शहर के आज के मौसम के साथ। नई इमारत बना रहे हैं? सालाना अनुमान भी पाएँ।',
  'Free and non-commercial: a student portfolio project. The demo needs no email and is deleted after 24 hours.': 'मुफ़्त और ग़ैर-व्यावसायिक: एक छात्र का पोर्टफ़ोलियो प्रोजेक्ट। डेमो के लिए ईमेल नहीं चाहिए, और वह 24 घंटे बाद मिट जाता है।',
  'New here? 1-minute tour': 'पहली बार आए हैं? 1 मिनट का परिचय', 'Just looking?': 'बस देख रहे हैं?',
  'Create your free account': 'अपना मुफ़्त खाता बनाएँ', 'Sign in to Energy Forecaster': 'एनर्जी फ़ोरकास्टर में साइन इन करें',
  'Continue with Google': 'Google से आगे बढ़ें', 'Email': 'ईमेल', 'Password': 'पासवर्ड', 'Creating account…': 'खाता बन रहा है…',
  'Signing in…': 'साइन इन हो रहा है…', 'Create account': 'खाता बनाएँ',
  'Use this': 'यही लें', 'Start the demo': 'डेमो शुरू करें', 'Floors': 'मंज़िलें',
  // results
  'Show in': 'इसमें दिखाएँ', 'Units': 'यूनिट', 'Print or save as PDF': 'प्रिंट करें या PDF सहेजें',
  'Add your rate in “Estimate my bill” to see rupees.': 'रुपये देखने के लिए “मेरे बिल का अनुमान” में अपना रेट डालें।',
  'Hello! Pick a task to start.': 'नमस्ते! शुरू करने के लिए एक काम चुनें।',
  // landing teaser
  'Try it now, no sign-up': 'अभी आज़माएँ, बिना साइन-अप',
  'Pick a city. We forecast a typical 1,000 m² office there for the next 7 days, using that city’s live weather.': 'एक शहर चुनें। हम वहाँ 1,000 m² के एक आम दफ़्तर की अगले 7 दिनों की बिजली खपत का अनुमान, उस शहर के ताज़ा मौसम से बताएँगे।',
  'Pick a city': 'शहर चुनें', 'Another city': 'कोई और शहर', 'Loading': 'लोड हो रहा है',
  'Your 7-day forecast will appear here.': 'आपका 7 दिन का अनुमान यहाँ दिखेगा।',
  'These are typical figures, not your building. Add your own building’s details and a bill to get a much closer forecast.': 'ये आम आँकड़े हैं, आपकी इमारत के नहीं। अपनी इमारत की जानकारी और बिल डालें, तो अनुमान कहीं ज़्यादा सटीक होगा।',
  'Try it on my building': 'मेरी इमारत पर आज़माएँ',
  // waking up
  'Waking up the server…': 'सर्वर जाग रहा है…',
  'This free site sleeps when nobody is using it. It takes about a minute to wake up. Thanks for waiting!': 'यह मुफ़्त साइट खाली होने पर सो जाती है। जागने में लगभग एक मिनट लगता है। इंतज़ार के लिए धन्यवाद!',
}

export const CAT_HI = { 'Education': 'शिक्षा', 'Office': 'दफ़्तर', 'Retail & food': 'दुकान और खान-पान', 'Lodging & dormitory': 'हॉस्टल और लॉज', 'Healthcare': 'स्वास्थ्य', 'Recreation & assembly': 'मनोरंजन और सभा', 'Public services': 'सार्वजनिक सेवा', 'Industrial & storage': 'उद्योग और गोदाम', 'Other': 'अन्य' }

const EVENT = 'ef-lang'
export const getLang = () => (getPrefs().lang === 'hi' ? 'hi' : 'en')
export function applyLang(l = getLang()) { document.documentElement.lang = l === 'hi' ? 'hi' : 'en' }
export function setLang(l) {
  setPrefs({ ...getPrefs(), lang: l })
  applyLang(l)
  window.dispatchEvent(new Event(EVENT))
}
export function tr(s, l = getLang()) { return l === 'hi' ? (HI[s] ?? s) : s }

// t('text') in components; re-renders when the language changes.
export function useT() {
  const [l, setL] = useState(getLang)
  useEffect(() => {
    const on = () => setL(getLang())
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  const t = s => tr(s, l)
  t.lang = l
  return t
}
