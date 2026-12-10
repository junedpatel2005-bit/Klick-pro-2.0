import { capitalizeWords } from "@/lib/utils";

const locationGroups = [
  {
    name: "Andhra Pradesh",
    districts: [
      "Anantapur",
      "Chittoor",
      "East Godavari",
      "Guntur",
      "Krishna",
      "Kurnool",
      "Prakasam",
      "Srikakulam",
      "Sri Potti Sriramulu Nellore",
      "Visakhapatnam",
      "Vizianagaram",
      "West Godavari",
      "YSR Kadapa",
    ],
  },
  {
    name: "Arunachal Pradesh",
    districts: [
      "Anjaw",
      "Changlang",
      "Dibang Valley",
      "East Kameng",
      "East Siang",
      "Kamle",
      "Kra Daadi",
      "Kurung Kumey",
      "Lepa Rada",
      "Lohit",
      "Longding",
      "Lower Dibang Valley",
      "Lower Siang",
      "Lower Subansiri",
      "Namsai",
      "Pakke Kessang",
      "Papum Pare",
      "Shi Yomi",
      "Siang",
      "Tawang",
      "Tirap",
      "Upper Siang",
      "Upper Subansiri",
      "West Kameng",
      "West Siang",
    ],
  },
  {
    name: "Assam",
    districts: [
      "Baksa",
      "Barpeta",
      "Biswanath",
      "Bongaigaon",
      "Cachar",
      "Charaideo",
      "Chirang",
      "Darrang",
      "Dhemaji",
      "Dhubri",
      "Dibrugarh",
      "Dima Hasao",
      "Goalpara",
      "Golaghat",
      "Hailakandi",
      "Hojai",
      "Jorhat",
      "Kamrup",
      "Kamrup Metropolitan",
      "Karbi Anglong",
      "Karimganj",
      "Kokrajhar",
      "Lakhimpur",
      "Majuli",
      "Morigaon",
      "Nagaon",
      "Nalbari",
      "Sivasagar",
      "Sonitpur",
      "South Salmara-Mankachar",
      "Tinsukia",
      "Udalguri",
      "West Karbi Anglong",
    ],
  },
  {
    name: "Bihar",
    districts: [
      "Araria",
      "Arwal",
      "Aurangabad",
      "Banka",
      "Begusarai",
      "Bhagalpur",
      "Bhojpur",
      "Buxar",
      "Darbhanga",
      "East Champaran",
      "Gaya",
      "Gopalganj",
      "Jamui",
      "Jehanabad",
      "Kaimur",
      "Katihar",
      "Khagaria",
      "Kishanganj",
      "Lakhisarai",
      "Madhepura",
      "Madhubani",
      "Munger",
      "Muzaffarpur",
      "Nalanda",
      "Nawada",
      "Patna",
      "Purnia",
      "Rohtas",
      "Saharsa",
      "Samastipur",
      "Saran",
      "Sheikhpura",
      "Sheohar",
      "Sitamarhi",
      "Siwan",
      "Supaul",
      "Vaishali",
      "West Champaran",
    ],
  },
  {
    name: "Chhattisgarh",
    districts: [
      "Balod",
      "Baloda Bazar",
      "Balrampur",
      "Bastar",
      "Bemetara",
      "Bijapur",
      "Bilaspur",
      "Dantewada",
      "Dhamtari",
      "Durg",
      "Gariaband",
      "Gaurela-Pendra-Marwahi",
      "Janjgir-Champa",
      "Jashpur",
      "Kabirdham",
      "Kanker",
      "Kondagaon",
      "Korba",
      "Koriya",
      "Mahasamund",
      "Mungeli",
      "Narayanpur",
      "Raigarh",
      "Raipur",
      "Rajnandgaon",
      "Sukma",
      "Surajpur",
      "Surguja",
    ],
  },
  { name: "Goa", districts: ["North Goa", "South Goa"] },
  {
    name: "Gujarat",
    districts: [
      "Ahmedabad",
      "Amreli",
      "Anand",
      "Aravalli",
      "Banaskantha",
      "Bharuch",
      "Bhavnagar",
      "Botad",
      "Chhota Udaipur",
      "Dahod",
      "Dang",
      "Devbhoomi Dwarka",
      "Gandhinagar",
      "Gir Somnath",
      "Jamnagar",
      "Junagadh",
      "Kheda",
      "Kutch",
      "Mahisagar",
      "Mehsana",
      "Morbi",
      "Narmada",
      "Navsari",
      "Panchmahal",
      "Patan",
      "Porbandar",
      "Rajkot",
      "Sabarkantha",
      "Surat",
      "Surendranagar",
      "Tapi",
      "Vadodara",
      "Valsad",
    ],
  },
  {
    name: "Haryana",
    districts: [
      "Ambala",
      "Bhiwani",
      "Charkhi Dadri",
      "Faridabad",
      "Fatehabad",
      "Gurugram",
      "Hisar",
      "Jhajjar",
      "Jind",
      "Kaithal",
      "Karnal",
      "Kurukshetra",
      "Mahendragarh",
      "Nuh",
      "Palwal",
      "Panchkula",
      "Panipat",
      "Rewari",
      "Rohtak",
      "Sirsa",
      "Sonipat",
      "Yamunanagar",
    ],
  },
  {
    name: "Himachal Pradesh",
    districts: [
      "Bilaspur",
      "Chamba",
      "Hamirpur",
      "Kangra",
      "Kinnaur",
      "Kullu",
      "Lahaul and Spiti",
      "Mandi",
      "Shimla",
      "Sirmaur",
      "Solan",
      "Una",
    ],
  },
  {
    name: "Jharkhand",
    districts: [
      "Bokaro",
      "Chatra",
      "Deoghar",
      "Dhanbad",
      "Dumka",
      "East Singhbhum",
      "Garhwa",
      "Giridih",
      "Godda",
      "Gumla",
      "Hazaribagh",
      "Jamtara",
      "Khunti",
      "Koderma",
      "Latehar",
      "Lohardaga",
      "Pakur",
      "Palamu",
      "Ramgarh",
      "Ranchi",
      "Sahebganj",
      "Seraikela Kharsawan",
      "Simdega",
      "West Singhbhum",
    ],
  },
  {
    name: "Karnataka",
    districts: [
      "Bagalkot",
      "Ballari",
      "Belagavi",
      "Bengaluru Rural",
      "Bengaluru Urban",
      "Bidar",
      "Chamarajanagar",
      "Chikkaballapur",
      "Chikkamagaluru",
      "Chitradurga",
      "Dakshina Kannada",
      "Davanagere",
      "Dharwad",
      "Gadag",
      "Hassan",
      "Haveri",
      "Kalaburagi",
      "Kodagu",
      "Kolar",
      "Koppal",
      "Mandya",
      "Mysuru",
      "Raichur",
      "Ramanagara",
      "Shivamogga",
      "Tumakuru",
      "Udupi",
      "Uttara Kannada",
      "Vijayapura",
      "Yadgir",
    ],
  },
  {
    name: "Kerala",
    districts: [
      "Alappuzha",
      "Ernakulam",
      "Idukki",
      "Kannur",
      "Kasaragod",
      "Kollam",
      "Kottayam",
      "Kozhikode",
      "Malappuram",
      "Palakkad",
      "Pathanamthitta",
      "Thiruvananthapuram",
      "Thrissur",
      "Wayanad",
    ],
  },
  {
    name: "Madhya Pradesh",
    districts: [
      "Agar Malwa",
      "Alirajpur",
      "Anuppur",
      "Ashoknagar",
      "Balaghat",
      "Barwani",
      "Betul",
      "Bhind",
      "Bhopal",
      "Burhanpur",
      "Chhatarpur",
      "Chhindwara",
      "Damoh",
      "Datia",
      "Dewas",
      "Dhar",
      "Dindori",
      "Guna",
      "Gwalior",
      "Harda",
      "Hoshangabad",
      "Indore",
      "Jabalpur",
      "Jhabua",
      "Katni",
      "Khandwa",
      "Khargone",
      "Mandla",
      "Mandsaur",
      "Morena",
      "Narsinghpur",
      "Neemuch",
      "Niwari",
      "Panna",
      "Raisen",
      "Rajgarh",
      "Ratlam",
      "Rewa",
      "Sagar",
      "Satna",
      "Sehore",
      "Seoni",
      "Shahdol",
      "Shajapur",
      "Sheopur",
      "Shivpuri",
      "Sidhi",
      "Singrauli",
      "Tikamgarh",
      "Ujjain",
      "Umaria",
      "Vidisha",
    ],
  },
  {
    name: "Maharashtra",
    districts: [
      "Ahmednagar",
      "Akola",
      "Amravati",
      "Aurangabad",
      "Beed",
      "Bhandara",
      "Buldhana",
      "Chandrapur",
      "Dhule",
      "Gadchiroli",
      "Gondia",
      "Hingoli",
      "Jalgaon",
      "Jalna",
      "Kolhapur",
      "Latur",
      "Mumbai City",
      "Mumbai Suburban",
      "Nagpur",
      "Nanded",
      "Nandurbar",
      "Nashik",
      "Osmanabad",
      "Palghar",
      "Parbhani",
      "Pune",
      "Raigad",
      "Ratnagiri",
      "Sangli",
      "Satara",
      "Sindhudurg",
      "Solapur",
      "Thane",
      "Wardha",
      "Washim",
      "Yavatmal",
    ],
  },
  {
    name: "Manipur",
    districts: [
      "Bishnupur",
      "Chandel",
      "Churachandpur",
      "Imphal East",
      "Imphal West",
      "Jiribam",
      "Kakching",
      "Kamjong",
      "Kangpokpi",
      "Noney",
      "Pherzawl",
      "Senapati",
      "Tamenglong",
      "Tengnoupal",
      "Thoubal",
      "Ukhrul",
    ],
  },
  {
    name: "Meghalaya",
    districts: [
      "East Garo Hills",
      "East Jaintia Hills",
      "East Khasi Hills",
      "North Garo Hills",
      "Ri Bhoi",
      "South Garo Hills",
      "South West Garo Hills",
      "South West Khasi Hills",
      "West Garo Hills",
      "West Jaintia Hills",
      "West Khasi Hills",
    ],
  },
  {
    name: "Mizoram",
    districts: [
      "Aizawl",
      "Champhai",
      "Hnahthial",
      "Khawzawl",
      "Kolasib",
      "Lawngtlai",
      "Lunglei",
      "Mamit",
      "Saiha",
      "Saitual",
      "Serchhip",
    ],
  },
  {
    name: "Nagaland",
    districts: [
      "Chumukedima",
      "Dimapur",
      "Kiphire",
      "Kohima",
      "Longleng",
      "Mokokchung",
      "Mon",
      "Noklak",
      "Peren",
      "Phek",
      "Tseminyu",
      "Tuensang",
      "Wokha",
      "Zunheboto",
    ],
  },
  {
    name: "Odisha",
    districts: [
      "Angul",
      "Balangir",
      "Balasore",
      "Bargarh",
      "Bhadrak",
      "Boudh",
      "Cuttack",
      "Debagarh",
      "Dhenkanal",
      "Gajapati",
      "Ganjam",
      "Jagatsinghpur",
      "Jajpur",
      "Jharsuguda",
      "Kalahandi",
      "Kandhamal",
      "Kendrapara",
      "Kendujhar",
      "Khordha",
      "Koraput",
      "Malkangiri",
      "Mayurbhanj",
      "Nabarangpur",
      "Nayagarh",
      "Nuapada",
      "Puri",
      "Rayagada",
      "Sambalpur",
      "Subarnapur",
      "Sundargarh",
    ],
  },
  {
    name: "Punjab",
    districts: [
      "Amritsar",
      "Barnala",
      "Bathinda",
      "Faridkot",
      "Fatehgarh Sahib",
      "Fazilka",
      "Ferozepur",
      "Gurdaspur",
      "Hoshiarpur",
      "Jalandhar",
      "Kapurthala",
      "Ludhiana",
      "Mansa",
      "Moga",
      "Mohali",
      "Muktsar",
      "Pathankot",
      "Patiala",
      "Rupnagar",
      "Sangrur",
      "Shaheed Bhagat Singh Nagar",
      "Tarn Taran",
    ],
  },
  {
    name: "Rajasthan",
    districts: [
      "Ajmer",
      "Alwar",
      "Banswara",
      "Baran",
      "Barmer",
      "Bharatpur",
      "Bhilwara",
      "Bikaner",
      "Bundi",
      "Chittorgarh",
      "Churu",
      "Dausa",
      "Dholpur",
      "Dungarpur",
      "Hanumangarh",
      "Jaipur",
      "Jaisalmer",
      "Jalore",
      "Jhalawar",
      "Jhunjhunu",
      "Jodhpur",
      "Karauli",
      "Kota",
      "Nagaur",
      "Pali",
      "Pratapgarh",
      "Rajsamand",
      "Sawai Madhopur",
      "Sikar",
      "Sirohi",
      "Sri Ganganagar",
      "Tonk",
      "Udaipur",
    ],
  },
  { name: "Sikkim", districts: ["East Sikkim", "North Sikkim", "South Sikkim", "West Sikkim"] },
  {
    name: "Tamil Nadu",
    districts: [
      "Ariyalur",
      "Chengalpattu",
      "Chennai",
      "Coimbatore",
      "Cuddalore",
      "Dharmapuri",
      "Dindigul",
      "Erode",
      "Kallakurichi",
      "Kanchipuram",
      "Kanyakumari",
      "Karur",
      "Krishnagiri",
      "Madurai",
      "Mayiladuthurai",
      "Nagapattinam",
      "Namakkal",
      "Nilgiris",
      "Perambalur",
      "Pudukkottai",
      "Ramanathapuram",
      "Ranipet",
      "Salem",
      "Sivaganga",
      "Tenkasi",
      "Thanjavur",
      "Theni",
      "Thoothukudi",
      "Tiruchirappalli",
      "Tirunelveli",
      "Tirupathur",
      "Tiruppur",
      "Tiruvallur",
      "Tiruvannamalai",
      "Tiruvarur",
      "Vellore",
      "Viluppuram",
      "Virudhunagar",
    ],
  },
  {
    name: "Telangana",
    districts: [
      "Adilabad",
      "Bhadradri Kothagudem",
      "Hyderabad",
      "Jagtial",
      "Jangaon",
      "Jayashankar Bhupalpally",
      "Jogulamba Gadwal",
      "Kamareddy",
      "Karimnagar",
      "Khammam",
      "Komaram Bheem",
      "Mahabubabad",
      "Mahabubnagar",
      "Mancherial",
      "Medak",
      "Medchal-Malkajgiri",
      "Mulugu",
      "Nagarkurnool",
      "Nalgonda",
      "Narayanpet",
      "Nirmal",
      "Nizamabad",
      "Peddapalli",
      "Rajanna Sircilla",
      "Ranga Reddy",
      "Sangareddy",
      "Siddipet",
      "Suryapet",
      "Vikarabad",
      "Wanaparthy",
      "Warangal Rural",
      "Warangal Urban",
      "Yadadri Bhuvanagiri",
    ],
  },
  {
    name: "Tripura",
    districts: [
      "Dhalai",
      "Gomati",
      "Khowai",
      "North Tripura",
      "Sepahijala",
      "South Tripura",
      "Unakoti",
      "West Tripura",
    ],
  },
  {
    name: "Uttar Pradesh",
    districts: [
      "Agra",
      "Aligarh",
      "Ambedkar Nagar",
      "Amethi",
      "Amroha",
      "Auraiya",
      "Ayodhya",
      "Azamgarh",
      "Baghpat",
      "Bahraich",
      "Ballia",
      "Balrampur",
      "Banda",
      "Barabanki",
      "Bareilly",
      "Basti",
      "Bhadohi",
      "Bijnor",
      "Budaun",
      "Bulandshahr",
      "Chandauli",
      "Chitrakoot",
      "Deoria",
      "Etah",
      "Etawah",
      "Farrukhabad",
      "Fatehpur",
      "Firozabad",
      "Gautam Buddha Nagar",
      "Ghaziabad",
      "Ghazipur",
      "Gonda",
      "Gorakhpur",
      "Hamirpur",
      "Hapur",
      "Hardoi",
      "Hathras",
      "Jalaun",
      "Jaunpur",
      "Jhansi",
      "Kannauj",
      "Kanpur Dehat",
      "Kanpur Nagar",
      "Kasganj",
      "Kaushambi",
      "Kushinagar",
      "Lakhimpur Kheri",
      "Lalitpur",
      "Lucknow",
      "Maharajganj",
      "Mahoba",
      "Mainpuri",
      "Mathura",
      "Mau",
      "Meerut",
      "Mirzapur",
      "Moradabad",
      "Muzaffarnagar",
      "Pilibhit",
      "Pratapgarh",
      "Prayagraj",
      "Raebareli",
      "Rampur",
      "Saharanpur",
      "Sambhal",
      "Sant Kabir Nagar",
      "Shahjahanpur",
      "Shamli",
      "Shravasti",
      "Siddharthnagar",
      "Sitapur",
      "Sonbhadra",
      "Sultanpur",
      "Unnao",
      "Varanasi",
    ],
  },
  {
    name: "Uttarakhand",
    districts: [
      "Almora",
      "Bageshwar",
      "Chamoli",
      "Champawat",
      "Dehradun",
      "Haridwar",
      "Nainital",
      "Pauri Garhwal",
      "Pithoragarh",
      "Rudraprayag",
      "Tehri Garhwal",
      "Udham Singh Nagar",
      "Uttarkashi",
    ],
  },
  {
    name: "West Bengal",
    districts: [
      "Alipurduar",
      "Bankura",
      "Birbhum",
      "Cooch Behar",
      "Dakshin Dinajpur",
      "Darjeeling",
      "Hooghly",
      "Howrah",
      "Jalpaiguri",
      "Jhargram",
      "Kalimpong",
      "Kolkata",
      "Malda",
      "Murshidabad",
      "Nadia",
      "North 24 Parganas",
      "Paschim Bardhaman",
      "Paschim Medinipur",
      "Purba Bardhaman",
      "Purba Medinipur",
      "Purulia",
      "South 24 Parganas",
      "Uttar Dinajpur",
    ],
  },
  {
    name: "Andaman and Nicobar Islands",
    districts: ["Nicobar", "North and Middle Andaman", "South Andaman"],
  },
  { name: "Chandigarh", districts: ["Chandigarh"] },
  {
    name: "Dadra and Nagar Haveli and Daman and Diu",
    districts: ["Dadra and Nagar Haveli", "Daman", "Diu"],
  },
  {
    name: "Delhi",
    districts: [
      "Central Delhi",
      "East Delhi",
      "New Delhi",
      "North Delhi",
      "North East Delhi",
      "North West Delhi",
      "Shahdara",
      "South Delhi",
      "South East Delhi",
      "South West Delhi",
      "West Delhi",
    ],
  },
  {
    name: "Jammu and Kashmir",
    districts: [
      "Anantnag",
      "Bandipora",
      "Baramulla",
      "Budgam",
      "Doda",
      "Ganderbal",
      "Jammu",
      "Kathua",
      "Kishtwar",
      "Kulgam",
      "Kupwara",
      "Poonch",
      "Pulwama",
      "Rajouri",
      "Ramban",
      "Reasi",
      "Samba",
      "Shopian",
      "Srinagar",
      "Udhampur",
    ],
  },
  { name: "Ladakh", districts: ["Kargil", "Leh"] },
  { name: "Lakshadweep", districts: ["Lakshadweep"] },
  { name: "Puducherry", districts: ["Karaikal", "Mahe", "Puducherry", "Yanam"] },
] as const;

export const getAllStates = (): string[] => locationGroups.map((item) => item.name);

const STATE_EXTRA_CITIES: Record<string, string[]> = {
  "Andaman and Nicobar Islands": ["Port Blair"],
  "Andhra Pradesh": [
    "Adoni",
    "Anakapalle",
    "Bhimavaram",
    "Chilakaluripet",
    "Dharmavaram",
    "Eluru",
    "Gudivada",
    "Guntakal",
    "Hindupur",
    "Kadapa",
    "Kakinada",
    "Machilipatnam",
    "Madanapalle",
    "Nandyal",
    "Narasaraopet",
    "Nellore",
    "Ongole",
    "Proddatur",
    "Rajahmundry",
    "Tadepalligudem",
    "Tenali",
    "Tirupati",
    "Vijayawada",
  ],
  "Arunachal Pradesh": ["Bomdila", "Itanagar", "Naharlagun", "Pasighat", "Roing", "Ziro"],
  Assam: ["Guwahati", "North Lakhimpur", "Silchar", "Tezpur"],
  Bihar: ["Ara", "Bettiah", "Bihar Sharif", "Chhapra", "Danapur", "Dehri", "Hajipur", "Motihari", "Sasaram"],
  Chhattisgarh: ["Ambikapur", "Bhilai", "Chirmiri", "Dalli-Rajhara", "Jagdalpur"],
  "Dadra and Nagar Haveli and Daman and Diu": ["Silvassa"],
  Delhi: ["Delhi", "Dwarka", "Rohini"],
  Goa: ["Mapusa", "Margao", "Mormugao", "Panaji", "Ponda", "Vasco da Gama"],
  Gujarat: [
    "Anjar",
    "Ankleshwar",
    "Bardoli",
    "Bhachau",
    "Bhuj",
    "Bilimora",
    "Borsad",
    "Chikhli",
    "Dabhoi",
    "Dahej",
    "Deesa",
    "Dholka",
    "Dwarka",
    "Gandhidham",
    "Godhra",
    "Gondal",
    "Halol",
    "Himmatnagar",
    "Idar",
    "Jetpur",
    "Kadi",
    "Kalol",
    "Karjan",
    "Keshod",
    "Khambhat",
    "Mandvi",
    "Mangrol",
    "Modasa",
    "Mundra",
    "Nadiad",
    "Padra",
    "Palanpur",
    "Palej",
    "Petlad",
    "Sanand",
    "Savarkundla",
    "Sihor",
    "Songadh",
    "Umbergaon",
    "Umreth",
    "Una",
    "Unjha",
    "Vapi",
    "Veraval",
    "Vyara",
    "Wankaner",
  ],
  Haryana: ["Bahadurgarh", "Gurgaon", "Hansi", "Manesar", "Narnaul", "Pinjore", "Thanesar"],
  "Himachal Pradesh": [
    "Baddi",
    "Dharamshala",
    "Kasauli",
    "Manali",
    "Nahan",
    "Palampur",
    "Paonta Sahib",
    "Parwanoo",
    "Sundernagar",
  ],
  "Jammu and Kashmir": ["Sopore"],
  Jharkhand: ["Adityapur", "Chas", "Jamshedpur", "Medininagar", "Phusro"],
  Karnataka: [
    "Bengaluru",
    "Bhadravati",
    "Dandeli",
    "Gokak",
    "Hospet",
    "Hubballi",
    "Hubli",
    "Karwar",
    "Mangalore",
    "Mangaluru",
    "Manipal",
    "Mysore",
    "Ranebennur",
    "Robertsonpet",
  ],
  Kerala: [
    "Aluva",
    "Angamaly",
    "Chalakudy",
    "Cherthala",
    "Guruvayur",
    "Kalamassery",
    "Kanhangad",
    "Kayamkulam",
    "Kochi",
    "Kodungallur",
    "Kottakkal",
    "Manjeri",
    "Muvattupuzha",
    "Nedumangad",
    "Neyyattinkara",
    "Nilambur",
    "Ottapalam",
    "Payyanur",
    "Perinthalmanna",
    "Ponnani",
    "Punalur",
    "Shoranur",
    "Thalassery",
    "Thiruvalla",
    "Thodupuzha",
    "Tirur",
  ],
  "Madhya Pradesh": ["Bina", "Itarsi", "Nagda", "Narmadapuram", "Pithampur"],
  Maharashtra: [
    "Ambernath",
    "Badlapur",
    "Baramati",
    "Bhiwandi",
    "Bhusawal",
    "Boisar",
    "Chhatrapati Sambhajinagar",
    "Dharashiv",
    "Dombivli",
    "Ichalkaranji",
    "Kalyan",
    "Karad",
    "Khopoli",
    "Lonavala",
    "Malegaon",
    "Mira-Bhayandar",
    "Mumbai",
    "Navi Mumbai",
    "Panvel",
    "Pimpri-Chinchwad",
    "Shirur",
    "Talegaon Dabhade",
    "Ulhasnagar",
    "Vasai-Virar",
    "Virar",
  ],
  Manipur: ["Imphal", "Moreh"],
  Meghalaya: ["Jowai", "Nongpoh", "Shillong", "Tura"],
  Mizoram: ["Siaha"],
  Nagaland: ["Kohima", "Mokokchung", "Wokha"],
  Odisha: ["Baleswar", "Baripada", "Berhampur", "Bhubaneswar", "Brahmapur", "Jeypore", "Paradip", "Rourkela"],
  Puducherry: ["Oulgaret"],
  Punjab: [
    "Abohar",
    "Batala",
    "Gobindgarh",
    "Khanna",
    "Malerkotla",
    "Nangal",
    "Phagwara",
    "Rajpura",
    "Sahibzada Ajit Singh Nagar",
    "Zirakpur",
  ],
  Rajasthan: ["Abu Road", "Balotra", "Beawar", "Bhiwadi", "Kishangarh", "Makrana", "Neemrana", "Sujangarh"],
  Sikkim: ["Gangtok", "Gyalshing", "Mangan", "Namchi", "Rangpo"],
  "Tamil Nadu": [
    "Ambur",
    "Avadi",
    "Hosur",
    "Karaikudi",
    "Kumbakonam",
    "Nagercoil",
    "Neyveli",
    "Pollachi",
    "Rajapalayam",
    "Sivakasi",
    "Tambaram",
    "Trichy",
    "Vaniyambadi",
  ],
  Telangana: ["Kothagudem", "Miryalaguda", "Ramagundam", "Secunderabad", "Warangal"],
  Tripura: ["Agartala", "Dharmanagar", "Udaipur"],
  "Uttar Pradesh": ["Greater Noida", "Modinagar", "Mughalsarai", "Noida", "Orai", "Renukoot"],
  Uttarakhand: ["Haldwani", "Kashipur", "Kotdwar", "Mussoorie", "Ramnagar", "Rishikesh", "Roorkee", "Rudrapur"],
  "West Bengal": [
    "Asansol",
    "Baharampur",
    "Bally",
    "Barasat",
    "Barrackpore",
    "Bhatpara",
    "Chinsurah",
    "Durgapur",
    "Haldia",
    "Kalyani",
    "Kharagpur",
    "Krishnanagar",
    "Madhyamgram",
    "Maheshtala",
    "Panihati",
    "Raiganj",
    "Serampore",
    "Siliguri",
  ],
};

/**
 * Returns all districts and major cities for a state, deduplicated and sorted alphabetically.
 */
export const getCitiesByState = (stateName: string): string[] => {
  const normalized = stateName.trim();
  if (!normalized) return [];
  const districts = locationGroups.find((item) => item.name === normalized)?.districts ?? [];
  const extras = STATE_EXTRA_CITIES[normalized] ?? [];
  return Array.from(new Set([...districts, ...extras])).sort((a, b) => a.localeCompare(b));
};

/**
 * Resolves the Indian state for an exact city/district name (case-insensitive).
 * Returns `preferredState` when it already contains the city, or the unique matching state.
 */
export const getStateByCity = (
  cityName: string,
  preferredState?: string | null,
): string | null => {
  const q = cityName.trim().toLowerCase();
  if (!q) return null;
  const matchedStates: string[] = [];
  for (const group of locationGroups) {
    const extras = STATE_EXTRA_CITIES[group.name] ?? [];
    const inDistricts = group.districts.some((d) => d.toLowerCase() === q);
    const inExtras = extras.some((c) => c.toLowerCase() === q);
    if (inDistricts || inExtras) {
      matchedStates.push(group.name);
    }
  }
  if (matchedStates.length === 0) return null;
  const preferred = preferredState?.trim();
  if (preferred && matchedStates.includes(preferred)) {
    return preferred;
  }
  return matchedStates.length === 1 ? matchedStates[0]! : null;
};

const EXTRA_CITIES = [
  "Ahmedabad",
  "Ahmednagar",
  "Navi Mumbai",
  "Greater Noida",
  "Noida",
  "Gurgaon",
  "Gurugram",
  "Vapi",
  "Navsari",
  "Bharuch",
  "Secunderabad",
  "Kochi",
  "Pimpri-Chinchwad",
  "Kalyan",
  "Dombivli",
  "Vasai-Virar",
  "Mira-Bhayandar",
  "Panvel",
  "Ujjain",
  "Siliguri",
  "Durgapur",
  "Asansol",
  "Rourkela",
  "Jamshedpur",
  "Dhanbad",
  "Bokaro",
  "Bhilai",
  "Bilaspur",
  "Guwahati",
  "Mangalore",
  "Mangaluru",
  "Mysore",
  "Mysuru",
  "Hubli",
  "Hubballi",
  "Trichy",
  "Tiruchirappalli",
  "Salem",
  "Madurai",
  "Coimbatore",
  "Vijayawada",
  "Tirupati",
  "Rajahmundry",
  "Guntur",
  "Warangal",
  "Nellore",
  "Roorkee",
  "Haldwani",
  "Rishikesh",
  "Shimla",
  "Manali",
  "Panaji",
  "Margao",
  "Imphal",
  "Shillong",
  "Gangtok",
  "Agartala",
  "Aizawl",
  "Kohima",
  "Itanagar",
  "Port Blair",
  "Daman",
  "Silvassa",
];

let cachedCities: string[] | null = null;
export const getAllCitiesAndDistricts = (): string[] => {
  if (cachedCities) return cachedCities;
  const set = new Set<string>();
  for (const group of locationGroups) {
    for (const d of group.districts) {
      set.add(d);
    }
  }
  for (const c of EXTRA_CITIES) {
    set.add(c);
  }
  for (const extraList of Object.values(STATE_EXTRA_CITIES)) {
    for (const c of extraList) {
      set.add(c);
    }
  }
  cachedCities = Array.from(set).sort((a, b) => a.localeCompare(b));
  return cachedCities;
};

/**
 * Matches raw state/district strings from Google's geocoding response
 * (e.g. "Pune District") against this list's canonical names.
 */
export function matchIndiaLocation(
  rawState: string | null | undefined,
  rawDistrict: string | null | undefined,
): { state: string; district: string } {
  const matchedState = rawState?.trim();
  if (!matchedState || !getAllStates().includes(matchedState)) return { state: "", district: "" };

  const normalizedDistrict = rawDistrict
    ?.replace(/\s+district$/i, "")
    .trim()
    .toLowerCase();
  const districtMatch = getDistrictsByState(matchedState).find(
    (item) => item.toLowerCase() === normalizedDistrict,
  );
  return { state: matchedState, district: districtMatch ?? "" };
}

export const getDistrictsByState = (stateName: string): string[] => [
  ...(locationGroups.find((item) => item.name === stateName)?.districts ?? []),
];

/**
 * Older jobs may have an address but no structured location fields because
 * those fields were added after the jobs were created. Keep marketplace
 * filters useful for those records until they are edited or backfilled.
 */
const PLUS_CODE_REGEX = /^[23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]{2,4}$/i;

function stripPostalCodes(value: string): string {
  return value
    .replace(/(?:[-–]\s*)?\b\d{5,6}\b/g, "")
    .replace(/[-–]\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function inferLocationFromAddress(address: string | null | undefined): {
  state: string | null;
  district: string | null;
} {
  if (!address) return { state: null, district: null };

  const cleanedParts = address
    .split(",")
    .map((part) => stripPostalCodes(part))
    .filter(Boolean);

  if (cleanedParts.length === 0) return { state: null, district: null };

  let stateIndex = -1;
  let stateEntry: (typeof locationGroups)[number] | undefined;
  for (let i = cleanedParts.length - 1; i >= 0; i--) {
    const candidate = cleanedParts[i]!.toLocaleLowerCase();
    const found = locationGroups.find((item) => item.name.toLocaleLowerCase() === candidate);
    if (found) {
      stateEntry = found;
      stateIndex = i;
      break;
    }
  }

  if (!stateEntry) {
    for (let i = cleanedParts.length - 1; i >= 0; i--) {
      const candidate = cleanedParts[i]!.toLocaleLowerCase();
      const foundByDistrict = locationGroups.find((group) =>
        group.districts.some((item) => item.toLocaleLowerCase() === candidate),
      );
      if (foundByDistrict) {
        const district = foundByDistrict.districts.find(
          (item) => item.toLocaleLowerCase() === candidate,
        );
        return { state: foundByDistrict.name, district: district ?? null };
      }
    }
    return { state: null, district: null };
  }

  let district: string | null = null;
  for (let i = stateIndex - 1; i >= 0; i--) {
    const candidate = cleanedParts[i]!.toLocaleLowerCase();
    const match = stateEntry.districts.find((item) => item.toLocaleLowerCase() === candidate);
    if (match) {
      district = match;
      break;
    }
  }
  if (!district) {
    for (const part of cleanedParts) {
      const candidate = part.toLocaleLowerCase();
      const match = stateEntry.districts.find((item) => item.toLocaleLowerCase() === candidate);
      if (match) {
        district = match;
        break;
      }
    }
  }

  // Google Maps addresses often include the city/town name right before `<State> <PIN>`
  // (e.g. `W3FF+5P2, Palej, Gujarat 392220, India`), which may not be a canonical district name.
  if (!district && stateIndex > 0) {
    for (let i = stateIndex - 1; i >= 0; i--) {
      const part = cleanedParts[i]!;
      if (PLUS_CODE_REGEX.test(part)) continue;
      if (/^\d+$/.test(part)) continue;
      if (/^(india|bharat)$/i.test(part)) continue;
      district = capitalizeWords(part) || part;
      break;
    }
  }

  return { state: stateEntry.name, district };
}

/**
 * Returns ONLY the Indian State for any location/address string,
 * strictly filtering out country names ("India", "Bharat") or raw country fallbacks.
 */
export function extractStateOnly(
  address: string | null | undefined,
  fallbackState?: string | null,
): string {
  if (fallbackState && fallbackState.trim()) {
    const trimmedFallback = fallbackState.trim();
    if (!/^india$/i.test(trimmedFallback) && !/^bharat$/i.test(trimmedFallback)) {
      const match = locationGroups.find(
        (g) => g.name.toLowerCase() === trimmedFallback.toLowerCase(),
      );
      if (match) return match.name;
      return trimmedFallback;
    }
  }

  if (!address || !address.trim()) {
    return "Maharashtra";
  }

  const raw = address.trim();
  const lower = raw.toLowerCase();

  // Try direct match from location groups
  for (const group of locationGroups) {
    if (lower.includes(group.name.toLowerCase())) {
      return group.name;
    }
  }

  // Try infer from address
  const inferred = inferLocationFromAddress(raw);
  if (inferred.state && !/^india$/i.test(inferred.state)) {
    return inferred.state;
  }

  // Check if any district matches and map to its parent state
  for (const group of locationGroups) {
    for (const dist of group.districts) {
      if (lower.includes(dist.toLowerCase())) {
        return group.name;
      }
    }
  }

  // Clean out "India" from parts
  const cleanParts = raw
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p && !/^india$/i.test(p) && !/^bharat$/i.test(p));

  if (cleanParts.length > 0) {
    return cleanParts[cleanParts.length - 1]!;
  }

  return "Maharashtra";
}
