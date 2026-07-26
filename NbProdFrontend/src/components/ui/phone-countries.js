// Minimal country/phone metadata with emoji flags and dial codes.
// Note: Keep list small to reduce bundle size; extend as needed.

export const PHONE_COUNTRIES = [
  { name: "India", iso2: "IN", dial: "+91", flag: "🇮🇳" },
  { name: "United States", iso2: "US", dial: "+1", flag: "🇺🇸" },
  { name: "United Kingdom", iso2: "GB", dial: "+44", flag: "🇬🇧" },
  { name: "Canada", iso2: "CA", dial: "+1", flag: "🇨🇦" },
  { name: "Afghanistan", iso2: "AF", dial: "+93", flag: "🇦🇫" },
  { name: "Albania", iso2: "AL", dial: "+355", flag: "🇦🇱" },
  { name: "Algeria", iso2: "DZ", dial: "+213", flag: "🇩🇿" },
  { name: "American Samoa", iso2: "AS", dial: "+1", flag: "🇦🇸" },
  { name: "Andorra", iso2: "AD", dial: "+376", flag: "🇦🇩" },
  { name: "Angola", iso2: "AO", dial: "+244", flag: "🇦🇴" },
  { name: "Anguilla", iso2: "AI", dial: "+1", flag: "🇦🇮" },
  { name: "Australia", iso2: "AU", dial: "+61", flag: "🇦🇺" },
  { name: "Austria", iso2: "AT", dial: "+43", flag: "🇦🇹" },
  { name: "Bangladesh", iso2: "BD", dial: "+880", flag: "🇧🇩" },
  { name: "Belgium", iso2: "BE", dial: "+32", flag: "🇧🇪" },
  { name: "Brazil", iso2: "BR", dial: "+55", flag: "🇧🇷" },
  { name: "China", iso2: "CN", dial: "+86", flag: "🇨🇳" },
  { name: "France", iso2: "FR", dial: "+33", flag: "🇫🇷" },
  { name: "Germany", iso2: "DE", dial: "+49", flag: "🇩🇪" },
  { name: "Hong Kong", iso2: "HK", dial: "+852", flag: "🇭🇰" },
  { name: "Ireland", iso2: "IE", dial: "+353", flag: "🇮🇪" },
  { name: "Italy", iso2: "IT", dial: "+39", flag: "🇮🇹" },
  { name: "Japan", iso2: "JP", dial: "+81", flag: "🇯🇵" },
  { name: "Kenya", iso2: "KE", dial: "+254", flag: "🇰🇪" },
  { name: "Mexico", iso2: "MX", dial: "+52", flag: "🇲🇽" },
  { name: "Nepal", iso2: "NP", dial: "+977", flag: "🇳🇵" },
  { name: "Netherlands", iso2: "NL", dial: "+31", flag: "🇳🇱" },
  { name: "New Zealand", iso2: "NZ", dial: "+64", flag: "🇳🇿" },
  { name: "Nigeria", iso2: "NG", dial: "+234", flag: "🇳🇬" },
  { name: "Pakistan", iso2: "PK", dial: "+92", flag: "🇵🇰" },
  { name: "Singapore", iso2: "SG", dial: "+65", flag: "🇸🇬" },
  { name: "South Africa", iso2: "ZA", dial: "+27", flag: "🇿🇦" },
  { name: "Spain", iso2: "ES", dial: "+34", flag: "🇪🇸" },
  { name: "Sri Lanka", iso2: "LK", dial: "+94", flag: "🇱🇰" },
  { name: "Sweden", iso2: "SE", dial: "+46", flag: "🇸🇪" },
  { name: "Switzerland", iso2: "CH", dial: "+41", flag: "🇨🇭" },
  { name: "Turkey", iso2: "TR", dial: "+90", flag: "🇹🇷" },
  { name: "United Arab Emirates", iso2: "AE", dial: "+971", flag: "🇦🇪" },
];

export const PHONE_DIAL_TO_COUNTRY = new Map(
  PHONE_COUNTRIES.map((c) => [c.dial, c])
);


