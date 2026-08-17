/**
 * Form Submitter Service
 * 
 * Handles server-side form submission for UnionActive forms
 * and generates bookmarklet code for client-side form filling.
 */

import * as cheerio from "cheerio";

const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const FETCH_TIMEOUT = 15000;

export interface UserFormData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  homeLocal: string;
  cardNumber: string;
  classification: string;
  cdlNumber?: string;
  osha10?: boolean;
  osha30?: boolean;
  notes?: string;
}

interface FormField {
  name: string;
  type: string;
  value: string;
  options?: string[]; // for select fields
}

interface ParsedForm {
  action: string;
  method: string;
  fields: FormField[];
  hiddenFields: Record<string, string>;
  platform: "unionactive" | "jotform" | "unknown";
}

/**
 * Fetch and parse a form page to discover its fields and action URL
 */
export async function parseFormPage(url: string): Promise<ParsedForm | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT);

    const response = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5",
      },
      signal: controller.signal,
      redirect: "follow",
    });

    clearTimeout(timeout);
    const html = await response.text();
    const $ = cheerio.load(html);

    // Detect platform
    let platform: "unionactive" | "jotform" | "unknown" = "unknown";
    if (url.includes("unionactive") || url.includes("form_page.cfm")) {
      platform = "unionactive";
    } else if (url.includes("jotform")) {
      platform = "jotform";
    }

    // Find the main form
    const form = $("form").filter((_, el) => {
      const action = $(el).attr("action") || "";
      // Skip login forms
      const hasLogin = $(el).find("input[name='username'], input[name='password']").length > 0;
      return !hasLogin && action !== "";
    }).first();

    if (!form.length) {
      // Try to find any form that isn't a login form
      const anyForm = $("form").filter((_, el) => {
        const hasLogin = $(el).find("input[name='username'], input[name='password']").length > 0;
        return !hasLogin;
      }).first();
      
      if (!anyForm.length) return null;
    }

    const targetForm = form.length ? form : $("form").last();
    let action = targetForm.attr("action") || "";
    const method = (targetForm.attr("method") || "POST").toUpperCase();

    // Resolve relative action URLs
    if (action && !action.startsWith("http")) {
      const urlObj = new URL(url);
      if (action.startsWith("/")) {
        action = `${urlObj.origin}${action}`;
      } else {
        action = `${urlObj.origin}/${action}`;
      }
    }

    const fields: FormField[] = [];
    const hiddenFields: Record<string, string> = {};

    targetForm.find("input, select, textarea").each((_, el) => {
      const name = $(el).attr("name") || "";
      const type = $(el).attr("type") || (el.tagName === "select" ? "select" : "text");
      const value = $(el).attr("value") || "";

      if (!name) return;

      if (type === "hidden") {
        hiddenFields[name] = value;
      } else if (type === "submit") {
        // skip submit buttons
      } else {
        const field: FormField = { name, type, value };
        if (el.tagName === "select" || type === "select") {
          field.options = [];
          $(el).find("option").each((_, opt) => {
            field.options!.push($(opt).attr("value") || $(opt).text().trim());
          });
        }
        fields.push(field);
      }
    });

    return { action, method, fields, hiddenFields, platform };
  } catch (error: any) {
    console.error(`[FormSubmitter] Failed to parse form at ${url}:`, error.message);
    return null;
  }
}

/**
 * Map user profile data to form fields based on field names
 */
export function mapUserDataToFields(
  userData: UserFormData,
  fields: FormField[],
  hiddenFields: Record<string, string>
): Record<string, string> {
  const formData: Record<string, string> = { ...hiddenFields };

  // Common field name patterns mapped to user data
  const fieldMapping: Record<string, string> = {
    // First name patterns
    "firstname": userData.firstName,
    "first_name": userData.firstName,
    "fname": userData.firstName,
    "first": userData.firstName,
    // Last name patterns
    "lastname": userData.lastName,
    "last_name": userData.lastName,
    "lname": userData.lastName,
    "last": userData.lastName,
    // Full name
    "name": `${userData.firstName} ${userData.lastName}`,
    "fullname": `${userData.firstName} ${userData.lastName}`,
    "full_name": `${userData.firstName} ${userData.lastName}`,
    // Email
    "email": userData.email,
    "email_address": userData.email,
    "emailaddress": userData.email,
    // Phone
    "phone": userData.phone,
    "phonenumber": userData.phone,
    "phone_number": userData.phone,
    "telephone": userData.phone,
    "tel": userData.phone,
    "cell": userData.phone,
    "mobile": userData.phone,
    // Local
    "local": userData.homeLocal,
    "homelocal": userData.homeLocal,
    "home_local": userData.homeLocal,
    "local_number": userData.homeLocal,
    "localnumber": userData.homeLocal,
    "localunion": userData.homeLocal,
    // Card number
    "card number": userData.cardNumber,
    "cardnumber": userData.cardNumber,
    "card_number": userData.cardNumber,
    "card": userData.cardNumber,
    "ticket": userData.cardNumber,
    "ticketnumber": userData.cardNumber,
    "ticket_number": userData.cardNumber,
    // Classification
    "classification": userData.classification,
    "class": userData.classification,
    "trade": userData.classification,
    "craft": userData.classification,
  };

  for (const field of fields) {
    const normalizedName = field.name.toLowerCase().replace(/[\s_-]+/g, "");
    
    // Try exact match first
    if (fieldMapping[field.name.toLowerCase()]) {
      formData[field.name] = fieldMapping[field.name.toLowerCase()];
      continue;
    }

    // Try normalized match
    for (const [key, value] of Object.entries(fieldMapping)) {
      const normalizedKey = key.replace(/[\s_-]+/g, "");
      if (normalizedName === normalizedKey || normalizedName.includes(normalizedKey)) {
        formData[field.name] = value;
        break;
      }
    }

    // Handle checkboxes
    if (field.type === "checkbox") {
      const checkName = field.name.toLowerCase();
      if (checkName.includes("cdl") && userData.cdlNumber) {
        formData[field.name] = field.value || "on";
      }
      if (checkName.includes("osha") && checkName.includes("10") && userData.osha10) {
        formData[field.name] = field.value || "on";
      }
      if (checkName.includes("osha") && checkName.includes("30") && userData.osha30) {
        formData[field.name] = field.value || "on";
      }
    }

    // Handle select fields - try to match classification
    if (field.type === "select" && field.options) {
      const fieldNameLower = field.name.toLowerCase();
      if (fieldNameLower.includes("classif") || fieldNameLower.includes("trade") || fieldNameLower.includes("craft")) {
        // Try to match the user's classification to available options
        const userClass = userData.classification.toLowerCase();
        const match = field.options.find(opt => 
          opt.toLowerCase().includes(userClass) || userClass.includes(opt.toLowerCase())
        );
        if (match) {
          formData[field.name] = match;
        }
      }
    }
  }

  return formData;
}

/**
 * Submit a form with the mapped data
 */
export async function submitForm(
  parsedForm: ParsedForm,
  formData: Record<string, string>
): Promise<{ success: boolean; message: string; responseUrl?: string }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT);

    // Build form body
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(formData)) {
      if (value) body.append(key, value);
    }

    const response = await fetch(parsedForm.action, {
      method: parsedForm.method,
      headers: {
        "User-Agent": USER_AGENT,
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5",
      },
      body: body.toString(),
      signal: controller.signal,
      redirect: "follow",
    });

    clearTimeout(timeout);
    const responseHtml = await response.text();
    const $ = cheerio.load(responseHtml);

    // Check for success indicators
    const pageText = $("body").text().toLowerCase();
    const isSuccess = 
      pageText.includes("thank you") ||
      pageText.includes("submitted") ||
      pageText.includes("received") ||
      pageText.includes("success") ||
      pageText.includes("confirmation") ||
      response.url.includes("finish") ||
      response.url.includes("thank") ||
      response.url.includes("success");

    // Check for error indicators
    const isError =
      pageText.includes("error") ||
      pageText.includes("required field") ||
      pageText.includes("please fill") ||
      pageText.includes("invalid");

    if (isSuccess && !isError) {
      return {
        success: true,
        message: "Form submitted successfully! Your book signing request has been sent.",
        responseUrl: response.url,
      };
    } else if (isError) {
      // Extract error message
      const errorText = $(".error, .alert, .warning, [class*='error']").text().trim() || 
                        "Form submission may have encountered an issue. Please verify on the union hall website.";
      return {
        success: false,
        message: errorText.substring(0, 500),
        responseUrl: response.url,
      };
    } else {
      return {
        success: true,
        message: "Form was submitted. Please check the union hall website to confirm your signing was received.",
        responseUrl: response.url,
      };
    }
  } catch (error: any) {
    console.error(`[FormSubmitter] Submission failed:`, error.message);
    return {
      success: false,
      message: `Submission failed: ${error.message}`,
    };
  }
}

/**
 * Generate bookmarklet JavaScript code that auto-fills forms
 * The bookmarklet fetches user data from our API and fills matching fields
 */
export function generateBookmarkletCode(apiBaseUrl: string): string {
  // This JavaScript runs in the context of the external page
  const code = `
(function(){
  var apiUrl='${apiBaseUrl}/api/trpc/profile.getPreFillData?batch=1&input='+encodeURIComponent(JSON.stringify({0:{json:{localNumber:0}}}));
  fetch(apiUrl,{credentials:'include'})
  .then(function(r){return r.json()})
  .then(function(data){
    var d=data[0].result.data.json;
    if(!d){alert('TRAMP GUIDE: No profile data found. Please save your info in the Dashboard first.');return;}
    var map={
      firstname:d.firstName,first_name:d.firstName,fname:d.firstName,first:d.firstName,
      lastname:d.lastName,last_name:d.lastName,lname:d.lastName,last:d.lastName,
      name:d.fullName,fullname:d.fullName,full_name:d.fullName,
      email:d.email,email_address:d.email,emailaddress:d.email,
      phone:d.phone,phonenumber:d.phone,phone_number:d.phone,telephone:d.phone,tel:d.phone,cell:d.phone,mobile:d.phone,
      local:d.homeLocal,homelocal:d.homeLocal,home_local:d.homeLocal,local_number:d.homeLocal,localnumber:d.homeLocal,localunion:d.homeLocal,
      'card number':d.cardNumber,cardnumber:d.cardNumber,card_number:d.cardNumber,card:d.cardNumber,ticket:d.cardNumber,
      classification:d.classification,class:d.classification,trade:d.classification,craft:d.classification,
      misc:d.notes||'',other:''
    };
    var filled=0;
    document.querySelectorAll('input,select,textarea').forEach(function(el){
      var n=(el.name||'').toLowerCase().replace(/[\\s_-]+/g,'');
      if(el.type==='hidden'||el.type==='submit')return;
      if(el.type==='checkbox'){
        var cn=el.name.toLowerCase();
        if(cn.includes('cdl')&&d.cdlNumber){el.checked=true;filled++;}
        if(cn.includes('osha')&&cn.includes('10')&&d.osha10==='Yes'){el.checked=true;filled++;}
        if(cn.includes('osha')&&cn.includes('30')&&d.osha30==='Yes'){el.checked=true;filled++;}
        return;
      }
      for(var k in map){
        var nk=k.replace(/[\\s_-]+/g,'');
        if(n===nk||n.includes(nk)){
          if(el.tagName==='SELECT'){
            var opts=el.options;
            for(var i=0;i<opts.length;i++){
              if(opts[i].value.toLowerCase().includes(map[k].toLowerCase())||opts[i].text.toLowerCase().includes(map[k].toLowerCase())){
                el.selectedIndex=i;filled++;break;
              }
            }
          }else{
            el.value=map[k];
            el.dispatchEvent(new Event('input',{bubbles:true}));
            el.dispatchEvent(new Event('change',{bubbles:true}));
            filled++;
          }
          break;
        }
      }
    });
    alert('TRAMP GUIDE: Filled '+filled+' fields! Review and submit the form.');
  })
  .catch(function(e){alert('TRAMP GUIDE: Error - '+e.message+'\\nMake sure you are logged in at your Tramp Guide app.');});
})();
`.replace(/\n/g, "").replace(/\s{2,}/g, " ");

  return `javascript:${encodeURIComponent(code)}`;
}
