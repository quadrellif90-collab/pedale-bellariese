import { DEFAULT_SITE } from "./defaults";
import { ROLE_PRESETS } from "./permissions";

/** Seed controllato DB vuoto: solo configurazione pubblica, ruoli, sponsor, catalogo. Nessun dato personale. */
export const BOOTSTRAP_SPONSORS=["Alexander","Allfood","Bellaria Express","BIM Color","Blu di Igea","Capitan Bagati","Edil BL","Epila Mbra","GAM Plastic","Gasperoni","Groupama","Igea Carni","Igea e Blu","Inox BIM","MaChef","Manica","Morri","Newtritions","RomagnaBanca"];
export const BOOTSTRAP_GARMENTS:Array<[string,string,number,string,string[]]>=[
["Maglia Ufficiale Estiva Nera","Maglie",4500,"maglia-ufficiale-nera",["2XS","XS","S","M","L","XL","2XL","3XL"]],
["Maglia Ufficiale Estiva Bianca","Maglie",4500,"maglia-ufficiale-bianca",["2XS","XS","S","M","L","XL","2XL","3XL"]],
["Maglia Estiva Bianca","Maglie",4500,"maglia-estiva-bianca",["XS","S","M","L","XL","2XL"]],
["Primaverile Leggera Ufficiale","Maglie",4500,"primaverile-leggera",["XS","S","M","L","XL","2XL"]],
["Primaverile Leggera Ufficiale Bianca","Maglie",4500,"primaverile-leggera-bianca",["XS","S","M","L","XL","2XL"]],
["Primaverile Felpata No Windstopper","Maglie",5000,"primaverile-leggera",["XS","S","M","L","XL","2XL"]],
["Primaverile Felpata Zerowind","Maglie",6000,"primaverile-zerowind",["XS","S","M","L","XL","2XL"]],
["Maglia Invernale","Maglie",7000,"maglia-invernale",["XS","S","M","L","XL","2XL"]],
["Pantalone Estivo Ufficiale","Pantaloncini",6000,"pantalone-ufficiale",["XS","S","M","L","XL","2XL"]],
["Pantalone Estivo Grigio","Pantaloncini",6000,"pantalone-grigio",["XS","S","M","L","XL","2XL"]],
["Pantalone Corto Felpato","Pantaloncini",6500,"pantalone-felpato",["XS","S","M","L","XL","2XL"]],
["Calzamaglia Lunga","Pantaloncini",7000,"calzamaglia",["XS","S","M","L","XL","2XL"]],
["Body Ufficiale","Body",10000,"body-ufficiale",["XS","S","M","L","XL"]],
["Body Bianco/Nero","Body",10000,"body-bianco-nero",["XS","S","M","L","XL"]],
["Body Bianco/Grigio","Body",10000,"body-bianco-grigio",["XS","S","M","L","XL"]],
["Smanicato EF Nero","Accessori",3000,"antivento",["XS","S","M","L","XL","2XL"]],
["Smanicato EF Bianco","Accessori",3000,"antivento",["XS","S","M","L","XL","2XL"]],
["Antivento","Accessori",4000,"antivento",["XS","S","M","L","XL","2XL"]],
["Antipioggia","Accessori",5500,"antipioggia",["XS","S","M","L","XL","2XL"]],
["Gabba Manica Corta","Maglie",7000,"gabba-corta",["XS","S","M","L","XL","2XL"]],
["Gabba Manica Lunga","Maglie",9000,"gabba-lunga",["XS","S","M","L","XL","2XL"]],
["Intimo Canotta","Accessori",2500,"intimo-canotta",["XS","S","M","L","XL","2XL"]],
["Intimo Manica Corta","Accessori",3000,"intimo-corta",["XS","S","M","L","XL","2XL"]],
["Intimo Manica Lunga","Accessori",4000,"intimo-lunga",["XS","S","M","L","XL","2XL"]],
["Berretta Felpata","Accessori",1500,"berretta",["S","M","L"]],
["Guantino Aero Bianco","Accessori",1500,"guantino-bianco",["XS","S","M","L","XL"]],
["Guantino Aero Nero","Accessori",1500,"guantino-nero",["XS","S","M","L","XL"]],
["Manicotti Felpati","Accessori",1500,"manicotti",["S","M","L"]],
["Gambali Felpati","Accessori",2000,"gambali",["S","M","L"]],
["Copriscarpe Aero Bianco","Accessori",2000,"copriscarpe",["M","L","XL"]],
["Calzino Aero Bianco","Accessori",2000,"calzino-aero",["S-M","L-XL"]],
["Calzino Aero Nero","Accessori",2000,"calzino-aero",["S-M","L-XL"]],
["Calzino Sartoria Bianco","Accessori",1000,"calzino-sartoria",["S-M","L-XL"]],
["Calzino Sartoria Nero","Accessori",1000,"calzino-sartoria",["S-M","L-XL"]]];
const slug=(s:string)=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
export function bootstrapSeed(season=new Date().getFullYear()){
 const garments=BOOTSTRAP_GARMENTS.map(([name,category,basePriceCents,file],i)=>({id:`capo-${slug(name)}`,name,category,basePriceCents,active:true,sortOrder:i+1,description:"Variazioni su misura +5€",imageFileId:"",imageUrl:`/images/vestiario/${file}.svg`,source:"bootstrap"}));
 const variants=BOOTSTRAP_GARMENTS.flatMap(([name,,,,sizes],i)=>sizes.map((size,j)=>({id:`${garments[i].id}-${slug(size)}`,garmentId:garments[i].id,label:size,size,priceCents:0,stockQty:0,active:true,sortOrder:j+1,source:"bootstrap"})));
 return {
  settings:[{id:"site",value:DEFAULT_SITE},{id:"season",value:{activeSeason:season}}],
  roles:ROLE_PRESETS.map(r=>({id:r.slug,slug:r.slug,name:r.name,description:r.description,isSystem:true,sortOrder:r.sortOrder})),
  role_permissions:ROLE_PRESETS.flatMap(r=>r.permissions.map(permission=>({id:`${r.slug}__${permission}`,roleId:r.slug,permission}))),
  sponsors:BOOTSTRAP_SPONSORS.map((name,i)=>({id:`sponsor-${slug(name)}`,name,active:true,sortOrder:i+1,url:"",source:"bootstrap"})),
  garments,garment_variants:variants,
 };
}
