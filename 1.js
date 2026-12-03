const BASE =
    "https://leginfo.legislature.ca.gov/faces/codedisplayexpand.xhtml?tocCode=";

const CODES = [
    "CONS", "BPC", "CIV", "CCP", "COM",
    "CORP", "EDC", "ELEC", "EVID", "FAM",
    "FIN", "FGC", "FAC", "GOV", "HNC",
    "HSC", "INS", "LAB", "MVC", "PEN",
    "PROB", "PCC", "PRC", "PUC", "RTC",
    "SHC", "UIC", "VEH", "WAT", "WIC"
];

const L3 = CODES.map((code, index) => ({
    id: index + 1,
    code,
    url: BASE + code,
    level: 3,
    state: "pending"
}));

console.table(L3);
