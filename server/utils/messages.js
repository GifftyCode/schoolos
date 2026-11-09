import { REGION } from "../config/region.js";

/**
 * Messages sent to people (notifications, emails, SMS) in the language each of them chose.
 * Write the English text with {fill-ins} through `tt(...)`; it is turned into the recipient's language when sent, and
 * stays English if there is no translation. Fill-ins can be text, numbers, another message, or a function of the
 * language (for dates and money, which are written differently in each language).
 */
export const LANGUAGES = ["en", "fr"];

/** @returns {{ key: string, vars?: object }} */
export const tt = (key, vars) => ({ key, vars });

const CATALOGS = {
  fr: {
    "{first} was marked absent today": "{first} a été noté absent aujourd'hui",
    "{full} was marked absent on {day}. If you weren't expecting this, please contact the school.": "{full} a été noté absent le {day}. Si vous ne vous y attendiez pas, veuillez contacter l'école.",
    "{first} was marked absent today. Please contact the school if this is unexpected.": "{first} a été noté absent aujourd'hui. Veuillez contacter l'école si c'est inattendu.",
    "{first} missed {subject}": "{first} a manqué le cours de {subject}",
    "{full} was in school on {day} but was marked absent from {subject}{slot}.": "{full} était à l'école le {day} mais a été noté absent du cours de {subject}{slot}.",
    "{first} was in school but missed {subject} today. Please check in with them.": "{first} était à l'école mais a manqué le cours de {subject} aujourd'hui. Merci de prendre de ses nouvelles.",
    "a lesson": "un cours",
    "New results: {subject}": "Nouveaux résultats : {subject}",
    "Results for \"{name}\" ({subject}, {class}) are now available.": "Les résultats de « {name} » ({subject}, {class}) sont disponibles.",
    "{first}'s report card is ready": "Le bulletin de {first} est prêt",
    "The {term} report card ({year}) for {full} has been published. You can read it and download a PDF.": "Le bulletin du {term} ({year}) de {full} a été publié. Vous pouvez le lire et télécharger un PDF.",
    "New invoice {number}": "Nouvelle facture {number}",
    "An invoice of {amount} for {first}'s {term} fees is due on {day}.": "Une facture de {amount} pour les frais de {term} de {first} est à régler le {day}.",
    "Payment received: {amount}": "Paiement reçu : {amount}",
    "Thank you. We received {amount} towards {number} (receipt {receipt}). {status}": "Merci. Nous avons reçu {amount} pour {number} (reçu {receipt}). {status}",
    "Remaining balance: {amount}.": "Solde restant : {amount}.",
    "This invoice is now fully paid.": "Cette facture est maintenant entièrement payée.",
    "Discount applied to {number}": "Remise appliquée à {number}",
    "{amount} was taken off {number} ({reason}). {status}": "{amount} ont été déduits de {number} ({reason}). {status}",
    "The new balance is {amount}.": "Le nouveau solde est de {amount}.",
    "The invoice is now fully paid.": "La facture est maintenant entièrement payée.",
    "Payment plan for {number}": "Échéancier de paiement pour {number}",
    "{number} can now be paid in {count} instalments: {parts}.": "{number} peut maintenant être payée en {count} versements : {parts}.",
    "{amount} by {day}": "{amount} avant le {day}",
    "Refund of {amount}": "Remboursement de {amount}",
    "The school has refunded {amount} ({reason}).{note}": "L'école a remboursé {amount} ({reason}).{note}",
    " It can take a few working days to reach your bank.": " Cela peut prendre quelques jours ouvrés avant d'arriver à votre banque.",
    "Application received": "Candidature reçue",
    "We've received {child}'s application and will be in touch soon.": "Nous avons bien reçu la candidature de {child} et reviendrons vers vous rapidement.",
    "Your application is under review": "Votre candidature est à l'étude",
    "{child}'s application is now being reviewed by our admissions team.": "La candidature de {child} est en cours d'examen par notre équipe d'admissions.",
    "We need more documents": "Nous avons besoin de documents supplémentaires",
    "Some documents for {child}'s application are still missing. Please upload them in the portal.": "Certains documents de la candidature de {child} manquent encore. Veuillez les téléverser sur le portail.",
    "Interview scheduled": "Entretien programmé",
    "An interview has been scheduled for {child}. Open the application to see the date and time.": "Un entretien a été programmé pour {child}. Ouvrez la candidature pour voir la date et l'heure.",
    "Entrance assessment scheduled": "Évaluation d'entrée programmée",
    "An entrance assessment has been scheduled for {child}. Open the application for details.": "Une évaluation d'entrée a été programmée pour {child}. Ouvrez la candidature pour les détails.",
    "An offer of a place": "Une proposition de place",
    "Good news: {child} has been offered a place. Please open the application to accept the offer.": "Bonne nouvelle : une place est proposée à {child}. Ouvrez la candidature pour accepter l'offre.",
    "Application update": "Mise à jour de la candidature",
    "{child}'s application has been placed on our waiting list. We'll contact you if a place opens.": "La candidature de {child} a été placée sur liste d'attente. Nous vous contacterons si une place se libère.",
    "Thank you for applying. We're sorry we can't offer {child} a place this time. Open the application for details.": "Merci de votre candidature. Nous regrettons de ne pouvoir proposer une place à {child} cette fois. Ouvrez la candidature pour les détails.",
    "Welcome!": "Bienvenue !",
    "{child} is now enrolled. We're delighted to welcome your family.": "{child} est maintenant inscrit(e). Nous sommes ravis d'accueillir votre famille.",
    "New homework: {title}": "Nouveau devoir : {title}",
    "{subject} · {class}. Due {day}.": "{subject} · {class}. À rendre le {day}.",
    // Emails
    "Button not working? Paste this link into your browser:": "Le bouton ne fonctionne pas ? Collez ce lien dans votre navigateur :",
    "This is an automated message — please do not reply.": "Ceci est un message automatique — merci de ne pas répondre.",
    "Hello {name},": "Bonjour {name},", "Welcome, {name}": "Bienvenue, {name}",
    "Verify your email — {school}": "Vérifiez votre e-mail — {school}",
    "Confirm your email address to finish setting up your account:": "Confirmez votre adresse e-mail pour terminer la configuration de votre compte :",
    "This link expires in 24 hours. If you didn't create an account, ignore this email.": "Ce lien expire dans 24 heures. Si vous n'avez pas créé de compte, ignorez cet e-mail.",
    "Confirm your email address to finish setting up your account.": "Confirmez votre adresse e-mail pour terminer la configuration de votre compte.",
    "Please confirm your email address to finish setting up your account.": "Veuillez confirmer votre adresse e-mail pour terminer la configuration de votre compte.",
    "Verify email address": "Vérifier l'adresse e-mail",
    "This link expires in 24 hours. If you didn't create an account, you can ignore this email.": "Ce lien expire dans 24 heures. Si vous n'avez pas créé de compte, vous pouvez ignorer cet e-mail.",
    "Reset your password — {school}": "Réinitialisez votre mot de passe — {school}",
    "We received a request to reset your password:": "Nous avons reçu une demande de réinitialisation de votre mot de passe :",
    "This link expires in 30 minutes. If you didn't ask for this, ignore this email — your password won't change.": "Ce lien expire dans 30 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail — votre mot de passe ne changera pas.",
    "Use this link to choose a new password.": "Utilisez ce lien pour choisir un nouveau mot de passe.",
    "Reset your password": "Réinitialisez votre mot de passe",
    "Hello {name}, we received a request to reset your password.": "Bonjour {name}, nous avons reçu une demande de réinitialisation de votre mot de passe.",
    "Choose a new password": "Choisir un nouveau mot de passe",
    "This link expires in 30 minutes. If you didn't request it, ignore this email — your password won't change.": "Ce lien expire dans 30 minutes. Si vous ne l'avez pas demandé, ignorez cet e-mail — votre mot de passe ne changera pas.",
    "Your password was changed — {school}": "Votre mot de passe a été modifié — {school}",
    "Your password was just changed and you've been signed out of all devices. If this wasn't you, contact the school office immediately.": "Votre mot de passe vient d'être modifié et vous avez été déconnecté de tous vos appareils. Si ce n'était pas vous, contactez immédiatement le secrétariat de l'école.",
    "Your password was changed.": "Votre mot de passe a été modifié.", "Password changed": "Mot de passe modifié",
    "Hello {name}, your password was just changed and you've been signed out of all devices.": "Bonjour {name}, votre mot de passe vient d'être modifié et vous avez été déconnecté de tous vos appareils.",
    "If this wasn't you, contact the school office immediately.": "Si ce n'était pas vous, contactez immédiatement le secrétariat de l'école.",
    "You're invited to {school}": "Vous êtes invité(e) à {school}",
    "An account has been created for you at {school} ({role}). Set your password to get started:": "Un compte a été créé pour vous à {school} ({role}). Définissez votre mot de passe pour commencer :",
    "This link expires in 7 days.": "Ce lien expire dans 7 jours.",
    "Your account is ready — set your password to get started.": "Votre compte est prêt — définissez votre mot de passe pour commencer.",
    "An account has been created for you at {school} as": "Un compte a été créé pour vous à {school} en tant que",
    "Set your password to get started.": "Définissez votre mot de passe pour commencer.", "Set up my account": "Configurer mon compte",
    "This link expires in 7 days. If you weren't expecting this, you can ignore this email.": "Ce lien expire dans 7 jours. Si vous ne vous y attendiez pas, vous pouvez ignorer cet e-mail.",
    "Open in the portal": "Ouvrir dans le portail", "Change which emails you receive": "Modifier les e-mails que vous recevez",
    "You're getting this email because of your notification settings. You can change what you receive at {url}": "Vous recevez cet e-mail en raison de vos paramètres de notification. Vous pouvez modifier ce que vous recevez sur {url}",
    "parent": "parent", "teacher": "enseignant", "student": "élève", "admin": "administrateur", "accountant": "comptable", "principal": "directeur",
    "vice principal": "directeur adjoint", "form tutor": "professeur principal", "librarian": "bibliothécaire", "nurse": "infirmier", "storekeeper": "magasinier", "gate officer": "agent d'accueil", "gate_officer": "agent d'accueil",
    "hr manager": "responsable RH", "admissions officer": "responsable des admissions", "transport manager": "responsable du transport", "super admin": "super administrateur",
    // PDF documents
    "Page {n} of {total}": "Page {n} sur {total}", "DRAFT": "BROUILLON", "Grading key": "Barème de notation", "Class teacher": "Professeur principal", Principal: "Directeur", "Parent / guardian": "Parent / tuteur", Registrar: "Secrétaire général",
    "Report card": "Bulletin", "Student report card": "Bulletin de l'élève", "{term}  ·  {year} academic year": "{term}  ·  année scolaire {year}",
    Student: "Élève", "Student ID": "N° d'élève", Class: "Classe", "Overall average": "Moyenne générale", "Overall grade": "Appréciation générale", "Position in class": "Rang dans la classe",
    "{rank} of {size}": "{rank} sur {size}", "Position {rank} of {size}": "Rang : {rank} sur {size}", "Academic performance": "Résultats scolaires",
    "No approved results are available for this term yet.": "Aucun résultat approuvé n'est encore disponible pour ce trimestre.",
    Subject: "Matière", Assessments: "Évaluations", Average: "Moyenne", Grade: "Appréciation", Remark: "Remarque", Attendance: "Présence", "Days recorded": "Jours enregistrés",
    Present: "Présent", Late: "En retard", Absent: "Absent", Excused: "Excusé", "Attendance rate": "Taux de présence", Comments: "Commentaires", Conduct: "Conduite",
    "Generated {date}": "Généré le {date}", "Not yet published": "Pas encore publié", "Academic transcript": "Relevé de notes", "Official record of published term results": "Relevé officiel des résultats trimestriels publiés",
    "Admission date": "Date d'admission", "No published results are on record yet.": "Aucun résultat publié n'est encore enregistré.", Overall: "Général", "Issued {date}": "Délivré le {date}",
    Cash: "Espèces", "Bank transfer": "Virement bancaire", Card: "Carte", Cheque: "Chèque", Other: "Autre", "Paid online (Paystack)": "Payé en ligne (Paystack)",
    Receipt: "Reçu", "Payment receipt": "Reçu de paiement", "Date received": "Date de réception", Invoice: "Facture", Term: "Trimestre", "Payment method": "Mode de paiement", Reference: "Référence",
    "AMOUNT RECEIVED": "MONTANT REÇU", "Balance remaining on this invoice": "Solde restant sur cette facture", "Invoice status": "Statut de la facture", "Paid in full": "Payée en totalité",
    "Invoice summary": "Récapitulatif de la facture", Item: "Article", Amount: "Montant", Discount: "Remise", "Invoice total": "Total de la facture", "Received by {name}": "Reçu par {name}",
    "This receipt confirms the payment above. Please keep it for your records.": "Ce reçu confirme le paiement ci-dessus. Veuillez le conserver pour vos dossiers.",
    "Fee statement": "Relevé des frais", "{year} academic year": "Année scolaire {year}", "All terms": "Tous les trimestres", "Total billed": "Total facturé", "Total paid": "Total payé", Outstanding: "Reste dû",
    Invoices: "Factures", "No invoices.": "Aucune facture.", Due: "Échéance", Total: "Total", Paid: "Payé", Balance: "Solde", Cancelled: "Annulée", "Payments received": "Paiements reçus",
    "No payments yet.": "Aucun paiement pour le moment.", Date: "Date", Method: "Mode", "Statement as at {date}": "Relevé au {date}",
    // Meetings
    "{parent} booked a meeting": "{parent} a réservé un rendez-vous",
    "{parent} booked {day} at {time} to talk about {student}.": "{parent} a réservé le {day} à {time} pour parler de {student}.",
    "A meeting was cancelled": "Un rendez-vous a été annulé",
    "The meeting {day} at {time} about {student} was cancelled by {who}.{reason}": "Le rendez-vous du {day} à {time} au sujet de {student} a été annulé par {who}.{reason}",
    "The meeting session {day} was cancelled, so your {time} meeting about {student} will not go ahead. Please book another time.": "La séance de rendez-vous du {day} a été annulée ; votre rendez-vous de {time} au sujet de {student} n'aura donc pas lieu. Veuillez réserver un autre créneau.",
    // Quizzes
    "New {kind}: {title}": "Nouveau : {kind} « {title} »", "exam": "examen", "quiz": "quiz",
    "A new {kind} is available online. Open Quizzes to take it.": "Disponible en ligne : {kind}. Ouvrez Quiz pour le passer.",
    // Scholarships
    "A scholarship was awarded to {first}": "Une bourse a été attribuée à {first}",
    "{name} ({value} off) has been awarded to {full} for {year}. It is taken off the fees automatically.": "{name} ({value} de réduction) a été attribuée à {full} pour {year}. Elle est déduite automatiquement des frais.",
    "A scholarship for {first} was paused": "Une bourse de {first} a été suspendue", "A scholarship for {first} is active again": "Une bourse de {first} est de nouveau active", "A scholarship for {first} has ended": "Une bourse de {first} est terminée",
    "The scholarship {name} for {full} is now {status}.{reason}": "La bourse {name} de {full} est maintenant {status}.{reason}", "suspended": "suspendue", "ended": "terminée", "active": "active",
    "Signed {date}": "Signé le {date}", "Verification code {code}. Check this report card is genuine at {url}": "Code de vérification {code}. Vérifiez l'authenticité de ce bulletin sur {url}",
    // Visitors
    "Your visitor has arrived": "Votre visiteur est arrivé", "{name} is at the gate to see you ({badge}).": "{name} est à l'entrée pour vous voir ({badge}).",
    "{first} is being collected": "{first} est récupéré(e)", "{student} was signed out at {time} with {who}.": "{student} est sorti(e) à {time} avec {who}.",
    "Someone not on your list is collecting {first}": "Une personne hors de votre liste vient chercher {first}",
    "{who} came to collect {student} at {time} and is not on the authorised list. The school may call you to confirm. If this is a mistake, contact the school now.": "{who} est venu(e) chercher {student} à {time} et ne figure pas sur la liste des personnes autorisées. L'école peut vous appeler pour confirmer. En cas d'erreur, contactez l'école immédiatement.",
    "{first} earned a merit": "{first} a obtenu un mérite",
    "A {kind} was recorded for {first}": "Un(e) {kind} a été enregistré(e) pour {first}",
  },
};

/** The locale used for dates and money in a language. French is always written the French way. */
export const localeFor = (lang) => (lang === "fr" ? "fr" : REGION.locale);

const text = (m, lang) => {
  if (m == null || typeof m === "string") return m ?? "";
  const template = CATALOGS[lang]?.[m.key] ?? m.key;
  return template.replace(/\{(\w+)\}/g, (whole, name) => {
    let v = m.vars?.[name];
    if (typeof v === "function") v = v(lang);
    if (v && typeof v === "object" && "key" in v) v = text(v, lang);
    return v === undefined || v === null ? whole : String(v);
  });
};

/** Turn a message (or plain text) into the language chosen. */
export const render = (m, lang = "en") => text(m, LANGUAGES.includes(lang) ? lang : "en");
