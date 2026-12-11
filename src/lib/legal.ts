import type { Locale } from "@/lib/i18n";
import type { Seller } from "@/lib/seller";

export type Section = { h: string; p: string[] };
export type LegalDoc = { updated: string; sections: Section[] };

// Date of the current text. Update it whenever the texts change.
const UPDATED = { it: "10 dicembre 2026", en: "10 December 2026" };

function sellerLines(s: Seller, shop: string, l: Locale): string[] {
  const it = l === "it";
  const lines = [`${it ? "Venditore" : "Seller"}: ${s.name || shop}`];
  if (s.address) lines.push(`${it ? "Sede" : "Address"}: ${s.address}`);
  if (s.vatId) lines.push(`${it ? "Partita IVA / Codice fiscale" : "VAT number / Tax code"}: ${s.vatId}`);
  if (s.registry) lines.push(`${it ? "Iscrizione" : "Registration"}: ${s.registry}`);
  if (s.email) lines.push(`Email: ${s.email}`);
  if (s.pec) lines.push(`PEC: ${s.pec}`);
  if (s.phone) lines.push(`${it ? "Telefono" : "Phone"}: ${s.phone}`);
  return lines;
}

const contactLine = (s: Seller, l: Locale) =>
  s.email ? (l === "it" ? `scrivendo a ${s.email}` : `by writing to ${s.email}`) : l === "it" ? "scrivendoci" : "by writing to us";

/* ------------------------------------------------------------------ TERMS */
export function termsDoc(l: Locale, s: Seller, shop: string): LegalDoc {
  const c = contactLine(s, l);
  if (l === "it") {
    return {
      updated: UPDATED.it,
      sections: [
        { h: "1. Venditore", p: [...sellerLines(s, shop, l), `Il sito è accessibile con il nome ${shop}.`] },
        { h: "2. Ambito di applicazione", p: [
          "Le presenti condizioni disciplinano la vendita a distanza dei prodotti presenti sul sito tra il venditore e il cliente. Si applicano, per i consumatori, le norme del Codice del Consumo (D.Lgs. 206/2005) e le altre norme inderogabili a tutela del consumatore.",
          "Per “consumatore” si intende la persona fisica che acquista per scopi estranei all'attività imprenditoriale, commerciale, artigianale o professionale eventualmente svolta.",
        ] },
        { h: "3. Prodotti", p: [
          "I prodotti sono fatti a mano. Ogni scheda indica descrizione, materiali, dimensioni, disponibilità e tempo di preparazione. Trattandosi di prodotti artigianali, piccole differenze di colore, forma o finitura rispetto alle fotografie sono normali.",
          "Alcuni prodotti sono pezzi unici o disponibili in quantità limitata: la disponibilità è verificata al momento dell'ordine. I prodotti indicati “su ordinazione” sono realizzati dopo l'ordine nel tempo indicato nella scheda.",
        ] },
        { h: "4. Prezzi", p: [
          "I prezzi sono indicati in euro. Il prezzo totale, comprensivo delle spese di spedizione e di eventuali imposte applicabili, è mostrato prima del pagamento e coincide con l'importo addebitato. Non sono previsti costi aggiuntivi non indicati.",
        ] },
        { h: "5. Come si conclude l'ordine", p: [
          "Per ordinare il cliente aggiunge i prodotti al carrello, indica l'email e il paese di consegna, accetta queste condizioni e preme il pulsante “Ordina con obbligo di pagare”. Il cliente viene poi indirizzato alla pagina di pagamento, dove inserisce indirizzo e dati di pagamento.",
          "Il contratto si conclude quando il pagamento è confermato e il venditore invia la conferma d'ordine via email. Il venditore può rifiutare o annullare un ordine per cause giustificate (ad esempio indisponibilità del prodotto o errore manifesto) rimborsando integralmente quanto eventualmente pagato.",
          "I dati inseriti possono essere corretti prima del pagamento. Dopo l'ordine il cliente può scriverci per correggere errori evidenti nell'indirizzo, finché il pacco non è stato spedito.",
        ] },
        { h: "6. Pagamento", p: [
          "Il pagamento avviene con carta tramite il fornitore di servizi di pagamento Stripe, sulla sua pagina sicura. Il venditore non vede né conserva i dati della carta.",
        ] },
        { h: "7. Spedizione e consegna", p: [
          "Spediamo dall'Italia verso i paesi selezionabili al checkout. Il costo di spedizione e la consegna stimata sono mostrati prima del pagamento. Le spedizioni sono affidate a corrieri; il tracking è comunicato per email appena disponibile.",
          "Salvo diverso accordo, il venditore consegna i prodotti entro 30 giorni dalla conclusione del contratto; per i prodotti su ordinazione vale il tempo indicato nella scheda, che comunque non supera tale termine salvo diverso accordo espresso.",
          "Il cliente è invitato a controllare l'integrità del pacco alla consegna e a segnalare subito al corriere e al venditore eventuali danni.",
        ] },
        { h: "8. Diritto di recesso", p: [
          "Il consumatore ha diritto di recedere dal contratto entro 14 giorni dal giorno in cui riceve i beni, senza dover indicare il motivo. Le modalità, il modulo tipo e le conseguenze del recesso sono descritti nella pagina “Recesso e resi”, che fa parte di queste condizioni.",
          "Il diritto di recesso non si applica ai beni confezionati su misura o chiaramente personalizzati e negli altri casi previsti dall'articolo 59 del Codice del Consumo.",
        ] },
        { h: "9. Garanzia legale di conformità", p: [
          "Il venditore risponde dei difetti di conformità dei beni secondo gli articoli 128 e seguenti del Codice del Consumo. Per far valere la garanzia il consumatore può contattarci " + c + ", indicando il numero d'ordine e descrivendo il difetto, se possibile con alcune fotografie.",
          "Trattandosi di prodotti fatti a mano, le caratteristiche proprie della lavorazione artigianale descritte nella scheda non costituiscono difetti di conformità.",
        ] },
        { h: "10. Assistenza e reclami", p: [
          "Per domande o reclami si può contattare il venditore " + c + ". Il consumatore può in ogni caso rivolgersi agli organismi di risoluzione alternativa delle controversie previsti dalla legge.",
        ] },
        { h: "11. Dati personali", p: ["Il trattamento dei dati personali è descritto nell'informativa sulla privacy, disponibile sul sito."] },
        { h: "12. Legge applicabile e foro competente", p: [
          "Il contratto è regolato dalla legge italiana, salve le norme di protezione del consumatore del paese di residenza che non possono essere derogate. Per le controversie con un consumatore è competente il giudice del luogo di residenza o domicilio del consumatore.",
        ] },
        { h: "13. Modifiche", p: ["Il venditore può modificare queste condizioni; le modifiche si applicano agli ordini successivi. Le condizioni applicabili a un ordine sono quelle in vigore al momento dell'ordine."] },
      ],
    };
  }
  return {
    updated: UPDATED.en,
    sections: [
      { h: "1. Seller", p: [...sellerLines(s, shop, l), `The site is operated under the name ${shop}.`] },
      { h: "2. Scope", p: [
        "These terms govern distance sales of the products on the site between the seller and the customer. For consumers, the Italian Consumer Code (Legislative Decree 206/2005) and other mandatory consumer protection rules apply.",
        "“Consumer” means a natural person who buys for purposes outside any business, commercial, craft or professional activity.",
      ] },
      { h: "3. Products", p: [
        "Products are handmade. Each product page gives the description, materials, dimensions, availability and preparation time. Because the products are handcrafted, small differences in colour, shape or finish compared with the photographs are normal.",
        "Some products are one-of-a-kind or available in limited quantities: availability is checked when you order. Products marked “made to order” are made after the order within the time stated on the product page.",
      ] },
      { h: "4. Prices", p: [
        "Prices are in euro. The total price, including shipping and any applicable taxes, is shown before payment and equals the amount charged. There are no additional costs that are not shown.",
      ] },
      { h: "5. How an order is concluded", p: [
        "To order, the customer adds products to the cart, enters an email address and the delivery country, accepts these terms and presses “Order with obligation to pay”. The customer is then sent to the payment page, where the address and payment details are entered.",
        "The contract is concluded when payment is confirmed and the seller sends the order confirmation by email. The seller may refuse or cancel an order for justified reasons (for example the product is unavailable or an obvious error) and will fully refund anything paid.",
        "Details can be corrected before payment. After ordering, the customer can write to us to correct obvious address errors until the parcel has been shipped.",
      ] },
      { h: "6. Payment", p: [
        "Payment is by card through the payment service provider Stripe, on its secure page. The seller does not see or store card details.",
      ] },
      { h: "7. Shipping and delivery", p: [
        "We ship from Italy to the countries selectable at checkout. The shipping cost and estimated delivery are shown before payment. Shipments are handled by carriers; tracking is sent by email as soon as it is available.",
        "Unless otherwise agreed, the seller delivers within 30 days of the conclusion of the contract; for made-to-order products the time on the product page applies and does not exceed that period unless expressly agreed.",
        "Customers are asked to check the parcel on delivery and report any damage to the carrier and to the seller straight away.",
      ] },
      { h: "8. Right of withdrawal", p: [
        "A consumer has the right to withdraw from the contract within 14 days of the day on which they receive the goods, without giving a reason. How to exercise it, the model form and the consequences are described on the “Withdrawal and returns” page, which forms part of these terms.",
        "The right of withdrawal does not apply to goods made to the consumer's specifications or clearly personalised, or in the other cases of Article 59 of the Consumer Code.",
      ] },
      { h: "9. Legal guarantee of conformity", p: [
        "The seller is liable for lack of conformity of the goods under Articles 128 ff. of the Consumer Code. To rely on the guarantee, the consumer can contact us " + c + ", stating the order number and describing the defect, with photographs if possible.",
        "Because products are handmade, the characteristics inherent in handcrafting that are described on the product page are not lack of conformity.",
      ] },
      { h: "10. Support and complaints", p: [
        "For questions or complaints you can contact the seller " + c + ". Consumers may in any case turn to the alternative dispute resolution bodies provided for by law.",
      ] },
      { h: "11. Personal data", p: ["The processing of personal data is described in the privacy notice available on the site."] },
      { h: "12. Governing law and jurisdiction", p: [
        "The contract is governed by Italian law, without prejudice to the mandatory consumer protection rules of the country of residence. For disputes with a consumer, the court of the consumer's place of residence or domicile has jurisdiction.",
      ] },
      { h: "13. Changes", p: ["The seller may change these terms; changes apply to later orders. The terms applicable to an order are those in force when it was placed."] },
    ],
  };
}

/* ---------------------------------------------------------------- RETURNS */
export function returnsDoc(l: Locale, s: Seller, shop: string, withdrawalUrl: string): LegalDoc {
  const c = contactLine(s, l);
  const addr = s.address || "—";
  if (l === "it") {
    return {
      updated: UPDATED.it,
      sections: [
        { h: "Diritto di recesso", p: [
          "Hai il diritto di recedere da questo contratto entro 14 giorni, senza dover fornire una motivazione. Il periodo di recesso scade dopo 14 giorni dal giorno in cui tu, o un terzo da te designato diverso dal vettore, acquisisci il possesso fisico dei beni. Se ordini più beni con un'unica consegna, il periodo decorre dal ricevimento dell'ultimo bene.",
        ] },
        { h: "Come esercitare il recesso", p: [
          "Per esercitare il diritto di recesso devi informarci della tua decisione con una dichiarazione esplicita: puoi usare la funzione online (" + withdrawalUrl + "), il modulo tipo qui sotto oppure " + c + ". Non serve un account: ti basta il numero d'ordine e l'email usata per l'ordine.",
          "Per rispettare il termine è sufficiente inviare la comunicazione prima della scadenza del periodo di recesso. Ti invieremo subito una conferma di ricezione con data e ora.",
        ] },
        { h: "Effetti del recesso", p: [
          "Se recedi, ti rimborseremo tutti i pagamenti ricevuti, compresi i costi di consegna standard (esclusi i costi supplementari se hai scelto un tipo di consegna diverso dalla più economica da noi offerta), senza ingiustificato ritardo e comunque entro 14 giorni dal giorno in cui siamo informati della tua decisione. Useremo lo stesso mezzo di pagamento da te usato per l'acquisto.",
          "Possiamo sospendere il rimborso fino al ricevimento dei beni o fino a quando dimostri di averli rispediti, se anteriore.",
        ] },
        { h: "Restituzione dei beni", p: [
          "Devi rispedire i beni, o consegnarli a noi, senza ingiustificato ritardo e comunque entro 14 giorni dal giorno in cui ci hai comunicato il recesso. Il termine è rispettato se rispedisci i beni prima della scadenza dei 14 giorni.",
          "Indirizzo per la restituzione: " + (s.name || shop) + ", " + addr + ". Ti consigliamo di usare un imballaggio adatto e una spedizione tracciata. Il costo diretto della restituzione è a tuo carico.",
          "Rispondi della diminuzione di valore dei beni risultante da una manipolazione diversa da quella necessaria per stabilirne la natura, le caratteristiche e il funzionamento.",
        ] },
        { h: "Quando il recesso non è previsto", p: [
          "Il diritto di recesso non si applica, tra l'altro, alla fornitura di beni confezionati su misura o chiaramente personalizzati (articolo 59 del Codice del Consumo). Se un prodotto è personalizzabile su richiesta, ti informiamo prima dell'ordine.",
        ] },
        { h: "Modulo tipo di recesso", p: [
          "(Compilare e restituire il presente modulo solo se si desidera recedere dal contratto.)",
          "A: " + (s.name || shop) + ", " + addr + (s.email ? ", " + s.email : ""),
          "Con la presente io/noi (*) notifico/notifichiamo (*) il recesso dal mio/nostro (*) contratto di vendita del seguente bene (*): ______",
          "Ordinato il (*) / ricevuto il (*): ______  —  Numero d'ordine: ______",
          "Nome del/dei consumatore/i: ______  —  Indirizzo del/dei consumatore/i: ______",
          "Data: ______  —  Firma (solo se il presente modulo è notificato in versione cartacea): ______",
          "(*) Cancellare la dicitura inutile.",
        ] },
      ],
    };
  }
  return {
    updated: UPDATED.en,
    sections: [
      { h: "Right of withdrawal", p: [
        "You have the right to withdraw from this contract within 14 days without giving any reason. The withdrawal period expires 14 days after the day on which you, or a third party other than the carrier and indicated by you, acquire physical possession of the goods. If you order several goods in one delivery, the period runs from receipt of the last good.",
      ] },
      { h: "How to exercise it", p: [
        "To exercise the right of withdrawal you must inform us of your decision by an unequivocal statement: you can use the online function (" + withdrawalUrl + "), the model form below, or " + c + ". No account is needed: the order number and the email used for the order are enough.",
        "To meet the deadline it is sufficient to send your communication before the withdrawal period expires. We will send you an acknowledgement of receipt with date and time straight away.",
      ] },
      { h: "Effects of withdrawal", p: [
        "If you withdraw, we will reimburse all payments received from you, including the costs of standard delivery (except supplementary costs if you chose a delivery type other than the least expensive standard delivery we offer), without undue delay and in any event within 14 days of the day we are informed of your decision. We will use the same means of payment you used for the purchase.",
        "We may withhold reimbursement until we have received the goods or until you have supplied evidence of having sent them back, whichever is earlier.",
      ] },
      { h: "Returning the goods", p: [
        "You must send back the goods or hand them over to us without undue delay and in any event within 14 days of the day you communicated your withdrawal. The deadline is met if you send back the goods before the 14 days have expired.",
        "Return address: " + (s.name || shop) + ", " + addr + ". We recommend suitable packaging and tracked shipping. The direct cost of returning the goods is yours.",
        "You are liable only for any diminished value of the goods resulting from handling other than what is necessary to establish their nature, characteristics and functioning.",
      ] },
      { h: "When withdrawal does not apply", p: [
        "The right of withdrawal does not apply, among other cases, to goods made to your specifications or clearly personalised (Article 59 of the Consumer Code). If a product can be personalised on request, we tell you before you order.",
      ] },
      { h: "Model withdrawal form", p: [
        "(Complete and return this form only if you wish to withdraw from the contract.)",
        "To: " + (s.name || shop) + ", " + addr + (s.email ? ", " + s.email : ""),
        "I/We (*) hereby give notice that I/We (*) withdraw from my/our (*) contract of sale of the following goods (*): ______",
        "Ordered on (*) / received on (*): ______  —  Order number: ______",
        "Name of consumer(s): ______  —  Address of consumer(s): ______",
        "Date: ______  —  Signature (only if this form is notified on paper): ______",
        "(*) Delete as appropriate.",
      ] },
    ],
  };
}

/* ---------------------------------------------------------------- PRIVACY */
export function privacyDoc(l: Locale, s: Seller, shop: string): LegalDoc {
  const mail = s.email ? s.email : l === "it" ? "i recapiti indicati nella pagina Contatti" : "the contact details on the Contact page";
  if (l === "it") {
    return {
      updated: UPDATED.it,
      sections: [
        { h: "1. Titolare del trattamento", p: [...sellerLines(s, shop, l), "Il titolare tratta i dati personali come descritto in questa informativa, ai sensi del Regolamento (UE) 2016/679 (GDPR)."] },
        { h: "2. Quali dati trattiamo", p: [
          "Dati dell'ordine: email, nome e cognome, indirizzo di consegna, prodotti ordinati, importi, stato del pagamento e della spedizione, eventuale tracking.",
          "Dati di pagamento: sono raccolti e trattati direttamente da Stripe sulla sua pagina di pagamento. Noi riceviamo solo l'esito del pagamento e un riferimento alla transazione; non vediamo né conserviamo il numero della carta.",
          "Richieste di recesso e comunicazioni: il messaggio che ci invii e i dati necessari a gestirlo.",
          "Dati tecnici: registri di sicurezza (ad esempio tentativi di accesso e richieste anomale) necessari a proteggere il sito.",
          "Consenso al marketing: se lo selezioni, registriamo la tua scelta (facoltativa).",
        ] },
        { h: "3. Perché li trattiamo e su quale base", p: [
          "Eseguire il contratto e gestire l'ordine, il pagamento, la spedizione, i rimborsi, il recesso e l'assistenza (art. 6.1.b GDPR).",
          "Adempiere obblighi di legge, in particolare contabili e fiscali (art. 6.1.c GDPR).",
          "Proteggere il sito e prevenire abusi e frodi, e tutelare i nostri diritti (legittimo interesse, art. 6.1.f GDPR).",
          "Inviarti novità e offerte, solo se hai dato il consenso (art. 6.1.a GDPR); puoi revocarlo in qualsiasi momento senza conseguenze sull'ordine.",
          "Per concludere l'ordine è necessario fornire email, paese e indirizzo di consegna: senza questi dati non possiamo eseguirlo.",
        ] },
        { h: "4. A chi comunichiamo i dati", p: [
          "Trattano i dati per nostro conto, come responsabili del trattamento o fornitori autonomi, i soggetti che ci permettono di offrire il servizio: Stripe (pagamenti), Vercel (hosting del sito), Supabase (database e archivio dei file), Resend (invio delle email transazionali), i corrieri incaricati della consegna, e i professionisti che ci assistono per gli adempimenti contabili e fiscali.",
          "Alcuni di questi fornitori possono trattare dati anche fuori dallo Spazio economico europeo; in tal caso il trasferimento avviene sulla base di una decisione di adeguatezza o di garanzie adeguate, come le clausole contrattuali standard.",
          "Non vendiamo i tuoi dati e non li usiamo per decisioni basate su trattamenti automatizzati che producano effetti giuridici nei tuoi confronti.",
        ] },
        { h: "5. Per quanto tempo li conserviamo", p: [
          "I dati dell'ordine e i documenti contabili sono conservati per il tempo richiesto dalla legge, di norma 10 anni.",
          "I registri tecnici di sicurezza sono conservati per il tempo strettamente necessario alla sicurezza del sito.",
          "Il consenso al marketing vale fino alla revoca.",
        ] },
        { h: "6. Cookie e strumenti simili", p: [
          "Il sito usa solo strumenti tecnici necessari al funzionamento: la memoria del browser per ricordare il contenuto del carrello sul tuo dispositivo e, per l'area riservata al personale, un cookie di sessione. Non usiamo cookie di profilazione né strumenti di analisi o pubblicità. La pagina di pagamento di Stripe è un sito separato, con le sue regole.",
        ] },
        { h: "7. I tuoi diritti", p: [
          "Puoi chiedere l'accesso ai tuoi dati, la rettifica, la cancellazione, la limitazione del trattamento, la portabilità e opporti al trattamento fondato sul legittimo interesse; puoi revocare il consenso quando vuoi. Per esercitare i diritti scrivi a " + mail + ".",
          "Hai inoltre il diritto di proporre reclamo all'autorità di controllo: in Italia, il Garante per la protezione dei dati personali (www.garanteprivacy.it).",
        ] },
      ],
    };
  }
  return {
    updated: UPDATED.en,
    sections: [
      { h: "1. Data controller", p: [...sellerLines(s, shop, l), "The controller processes personal data as described in this notice, under Regulation (EU) 2016/679 (GDPR)."] },
      { h: "2. What data we process", p: [
        "Order data: email, first and last name, delivery address, products ordered, amounts, payment and shipping status, tracking if any.",
        "Payment data: collected and processed directly by Stripe on its payment page. We only receive the outcome of the payment and a transaction reference; we do not see or store the card number.",
        "Withdrawal requests and communications: the message you send us and the data needed to handle it.",
        "Technical data: security logs (for example login attempts and abnormal requests) needed to protect the site.",
        "Marketing consent: if you select it, we record your (optional) choice.",
      ] },
      { h: "3. Why we process it and on what basis", p: [
        "To perform the contract and manage the order, payment, shipping, refunds, withdrawal and support (Art. 6(1)(b) GDPR).",
        "To comply with legal obligations, in particular accounting and tax (Art. 6(1)(c) GDPR).",
        "To protect the site, prevent abuse and fraud, and defend our rights (legitimate interest, Art. 6(1)(f) GDPR).",
        "To send you news and offers, only if you gave consent (Art. 6(1)(a) GDPR); you can withdraw it at any time with no effect on your order.",
        "To place an order you must provide email, country and delivery address: without them we cannot perform it.",
      ] },
      { h: "4. Who we share data with", p: [
        "The following process data on our behalf, as processors or independent providers, to let us offer the service: Stripe (payments), Vercel (site hosting), Supabase (database and file storage), Resend (transactional emails), the carriers delivering your order, and the professionals assisting us with accounting and tax obligations.",
        "Some of these providers may also process data outside the European Economic Area; in that case the transfer relies on an adequacy decision or appropriate safeguards such as standard contractual clauses.",
        "We do not sell your data and do not use it for automated decision-making producing legal effects on you.",
      ] },
      { h: "5. How long we keep it", p: [
        "Order data and accounting records are kept for the period required by law, normally 10 years.",
        "Technical security logs are kept only as long as strictly needed for site security.",
        "Marketing consent lasts until withdrawn.",
      ] },
      { h: "6. Cookies and similar tools", p: [
        "The site uses only technical tools needed for it to work: the browser storage that remembers the content of your cart on your device and, for the staff area, a session cookie. We use no profiling cookies and no analytics or advertising tools. The Stripe payment page is a separate site with its own rules.",
      ] },
      { h: "7. Your rights", p: [
        "You can request access to your data, rectification, erasure, restriction of processing and portability, and object to processing based on legitimate interest; you can withdraw consent at any time. To exercise your rights write to " + mail + ".",
        "You also have the right to lodge a complaint with the supervisory authority: in Italy, the Garante per la protezione dei dati personali (www.garanteprivacy.it).",
      ] },
    ],
  };
}
