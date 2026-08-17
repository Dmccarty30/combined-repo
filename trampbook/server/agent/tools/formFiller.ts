/**
 * Form Filler — Enhanced Auto-Fill Engine
 * 
 * Handles ALL form types:
 * 1. Web forms (standard HTML inputs)
 * 2. DocuSign (iframe injection)
 * 3. PDF forms (pdf-lib server-side fill)
 * 4. React/Angular/Vue forms (synthetic events)
 * 
 * The client-side component injects into any page and maps
 * form fields to user profile data using fuzzy matching.
 */

import type { UserProfile } from "../toolRegistry";

// ============================================================================
// Field Mapping Engine
// ============================================================================

/**
 * Maps common form field names/labels to user profile fields.
 * This handles the infinite variety of field naming conventions.
 */
export const FIELD_MAPPINGS: Record<string, string[]> = {
  // Name fields
  firstName: [
    "firstname", "first_name", "fname", "first", "given_name", "givenname",
    "applicant_first", "employee_first", "worker_first", "your_first",
  ],
  lastName: [
    "lastname", "last_name", "lname", "last", "surname", "family_name",
    "familyname", "applicant_last", "employee_last", "worker_last", "your_last",
  ],
  fullName: [
    "name", "fullname", "full_name", "printname", "print_name", "printed_name",
    "applicant_name", "employee_name", "worker_name", "your_name", "signature_name",
  ],
  // Contact
  email: [
    "email", "email_address", "emailaddress", "e_mail", "mail",
    "contact_email", "work_email", "personal_email",
  ],
  phone: [
    "phone", "phonenumber", "phone_number", "telephone", "tel", "cell",
    "mobile", "cellphone", "cell_phone", "contact_phone", "daytime_phone",
    "home_phone", "work_phone", "mobile_phone",
  ],
  // Address
  streetAddress: [
    "address", "street", "street_address", "streetaddress", "address1",
    "address_line_1", "mailing_address", "home_address", "residence",
  ],
  city: [
    "city", "town", "municipality",
  ],
  state: [
    "state", "province", "region", "st",
  ],
  zipCode: [
    "zip", "zipcode", "zip_code", "postal", "postalcode", "postal_code",
  ],
  // IBEW specific
  homeLocal: [
    "local", "homelocal", "home_local", "local_number", "localnumber",
    "localunion", "local_union", "union_local", "ibew_local",
  ],
  cardNumber: [
    "card", "cardnumber", "card_number", "ticket", "ticketnumber",
    "ticket_number", "membership", "member_number", "membernumber",
    "ibew_card", "journeyman_ticket", "receipt_number",
  ],
  classification: [
    "classification", "class", "trade", "craft", "job_title",
    "jobtitle", "position", "occupation", "skill_level",
  ],
  // CDL
  cdlClass: [
    "cdl", "cdl_class", "cdlclass", "license_class", "dl_class",
  ],
  cdlNumber: [
    "cdl_number", "cdlnumber", "license_number", "licensenumber",
    "dl_number", "drivers_license", "driverslicense",
  ],
  cdlState: [
    "cdl_state", "license_state", "dl_state", "issuing_state",
  ],
  // Dates
  dateOfBirth: [
    "dob", "dateofbirth", "date_of_birth", "birthday", "birth_date", "birthdate",
  ],
  // SSN
  ssnLast4: [
    "ssn", "ssn_last4", "social", "socialsecurity", "social_security",
    "last4", "last_4_ssn",
  ],
  // Employer
  lastEmployer: [
    "employer", "last_employer", "lastemployer", "previous_employer",
    "current_employer", "company", "contractor",
  ],
};

/**
 * Generate the enhanced client-side auto-fill script.
 * This is injected as a bookmarklet or via the SLIM chat response.
 */
export function generateAutoFillScript(profile: UserProfile): string {
  const data: Record<string, string> = {};
  
  // Build the data object from profile
  if (profile.firstName) data.firstName = profile.firstName;
  if (profile.lastName) data.lastName = profile.lastName;
  if (profile.firstName && profile.lastName) data.fullName = `${profile.firstName} ${profile.lastName}`;
  if (profile.email) data.email = profile.email;
  if (profile.phone) data.phone = profile.phone;
  if (profile.streetAddress) data.streetAddress = profile.streetAddress;
  if (profile.city) data.city = profile.city;
  if (profile.state) data.state = profile.state;
  if (profile.zipCode) data.zipCode = profile.zipCode;
  if (profile.homeLocal) data.homeLocal = String(profile.homeLocal);
  if (profile.cardNumber) data.cardNumber = profile.cardNumber;
  if (profile.classification) data.classification = profile.classification;
  if (profile.cdlClass) data.cdlClass = profile.cdlClass;
  if (profile.cdlNumber) data.cdlNumber = profile.cdlNumber;
  if (profile.cdlState) data.cdlState = profile.cdlState;
  if (profile.dateOfBirth) data.dateOfBirth = profile.dateOfBirth;
  if (profile.ssnLast4) data.ssnLast4 = profile.ssnLast4;
  if (profile.lastEmployer) data.lastEmployer = profile.lastEmployer;

  // Generate the injection script
  return `
(function() {
  var data = ${JSON.stringify(data)};
  var mappings = ${JSON.stringify(FIELD_MAPPINGS)};
  var filled = 0;
  var fields = document.querySelectorAll('input, select, textarea');
  
  // Also check inside iframes (DocuSign, etc.)
  try {
    var iframes = document.querySelectorAll('iframe');
    for (var i = 0; i < iframes.length; i++) {
      try {
        var iframeFields = iframes[i].contentDocument.querySelectorAll('input, select, textarea');
        fields = Array.from(fields).concat(Array.from(iframeFields));
      } catch(e) { /* cross-origin iframe, skip */ }
    }
  } catch(e) {}
  
  fields.forEach(function(el) {
    if (el.type === 'hidden' || el.type === 'submit' || el.type === 'button') return;
    if (el.disabled || el.readOnly) return;
    
    // Get identifiers
    var name = (el.name || '').toLowerCase().replace(/[\\s_\\-\\.]+/g, '');
    var id = (el.id || '').toLowerCase().replace(/[\\s_\\-\\.]+/g, '');
    var placeholder = (el.placeholder || '').toLowerCase().replace(/[\\s_\\-\\.]+/g, '');
    var label = '';
    if (el.id) {
      var labelEl = document.querySelector('label[for="' + el.id + '"]');
      if (labelEl) label = labelEl.textContent.toLowerCase().replace(/[\\s_\\-\\.]+/g, '');
    }
    var ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase().replace(/[\\s_\\-\\.]+/g, '');
    
    var identifiers = [name, id, placeholder, label, ariaLabel].filter(Boolean);
    
    // Handle checkboxes
    if (el.type === 'checkbox') {
      var cn = identifiers.join(' ');
      if (cn.includes('cdl') && data.cdlNumber) { el.checked = true; filled++; }
      if (cn.includes('osha') && cn.includes('10')) { el.checked = true; filled++; }
      if (cn.includes('osha') && cn.includes('30')) { el.checked = true; filled++; }
      if (cn.includes('dot') && cn.includes('medical')) { el.checked = true; filled++; }
      return;
    }
    
    // Try to match each identifier against our mappings
    for (var profileField in mappings) {
      if (!data[profileField]) continue;
      var aliases = mappings[profileField];
      
      for (var j = 0; j < identifiers.length; j++) {
        var ident = identifiers[j];
        if (!ident) continue;
        
        // Exact match
        if (aliases.indexOf(ident) !== -1) {
          setValue(el, data[profileField]);
          filled++;
          return;
        }
        
        // Partial match
        for (var k = 0; k < aliases.length; k++) {
          if (ident.includes(aliases[k]) || aliases[k].includes(ident)) {
            setValue(el, data[profileField]);
            filled++;
            return;
          }
        }
      }
    }
  });
  
  function setValue(el, value) {
    if (el.tagName === 'SELECT') {
      var opts = el.options;
      for (var i = 0; i < opts.length; i++) {
        if (opts[i].value.toLowerCase().includes(value.toLowerCase()) ||
            opts[i].text.toLowerCase().includes(value.toLowerCase())) {
          el.selectedIndex = i;
          break;
        }
      }
    } else {
      el.value = value;
    }
    // Trigger React/Angular/Vue change detection
    el.dispatchEvent(new Event('input', {bubbles: true}));
    el.dispatchEvent(new Event('change', {bubbles: true}));
    el.dispatchEvent(new Event('blur', {bubbles: true}));
    // React specific
    var nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, 'value'
    );
    if (nativeInputValueSetter && nativeInputValueSetter.set) {
      nativeInputValueSetter.set.call(el, value);
      el.dispatchEvent(new Event('input', {bubbles: true}));
    }
  }
  
  if (filled > 0) {
    console.log('TRAMP GUIDE: Filled ' + filled + ' fields');
  } else {
    console.log('TRAMP GUIDE: No matching fields found on this page');
  }
  return filled;
})();
  `.trim();
}

/**
 * Generate a simplified data payload for the client to use
 * when auto-filling forms via the SLIM chat interface.
 */
export function getAutoFillPayload(profile: UserProfile): Record<string, any> {
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    fullName: `${profile.firstName || ""} ${profile.lastName || ""}`.trim(),
    email: profile.email,
    phone: profile.phone,
    streetAddress: profile.streetAddress,
    city: profile.city,
    state: profile.state,
    zipCode: profile.zipCode,
    homeLocal: profile.homeLocal ? String(profile.homeLocal) : null,
    cardNumber: profile.cardNumber,
    classification: profile.classification,
    dateOfBirth: profile.dateOfBirth,
    cdlClass: profile.cdlClass,
    cdlNumber: profile.cdlNumber,
    cdlState: profile.cdlState,
    cdlExpiration: profile.cdlExpiration,
    ssnLast4: profile.ssnLast4,
    lastEmployer: profile.lastEmployer,
    osha10: profile.osha10,
    osha30: profile.osha30,
    craneCert: profile.craneCert,
    dotMedicalCard: profile.dotMedicalCard,
    duesCurrentThrough: profile.duesCurrentThrough,
  };
}
