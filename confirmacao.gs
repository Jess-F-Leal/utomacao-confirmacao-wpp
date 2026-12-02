// =================================================================
// ⚙️ CONFIGURAÇÃO INDIVIDUAL DO ANALISTA (MODELO LICENÇA)
// =================================================================
const CONFIG_USUARIO = {
  nomeAnalista: "Analista",
  emailAnalista: "analista@exemplo.com",
  dominioInterno: "@empresa",
  tokenHubspot: "SEU_TOKEN_HUBSPOT_AQUI",
  geminiApiKey: "SUA_CHAVE_GEMINI_AQUI",

  // --- CONFIGURAÇÕES DA CONFIRMAÇÃO E GRAVAÇÃO NO WHATSAPP ---
  idAgenda: "primary", // "primary" puxa automaticamente a agenda principal de quem logar
  idPastaGravacoes: "SEU_ID_DE_PASTA_AQUI", // ID da pasta geral de gravações do Drive
  linkMeetPadrao: "https://meet.google.com/exemplo-sala", // Usado se o evento não tiver link do Meet
  minutosAntesReuniao: 30, // Antecedência base do disparo em minutos
  autoEnviarWpp: true, // false = só cola no grupo para conferir | true = aperta Enter e envia sozinho
  apenasQuandoForOrganizador: true, // true = ignora reuniões onde você entrou apenas como convidado (invite)

  // --- DICIONÁRIO "DE -> PARA" (Nome na Agenda/Drive : Nome do Grupo no WhatsApp) ---
  apelidosGruposWpp: {
    "Cliente Exemplo A": "Grupo Cliente A",
    "Empresa Exemplo B": "Grupo Cliente B"
  },

  // --- PREFIXOS IGNORADOS NA BUSCA (pode adicionar novos aqui quando precisar) ---
  prefixosIgnorar: [
    "Radar e-CAC",
    "Radar eCAC",
    "R1 de acompanhamento",
    "R2 de acompanhamento",
    "R3 de acompanhamento",
    "e-CAC",
    "eCAC",
    "R1",
    "R2",
    "R3",
    "R4",
    "R5",
    "Radar",
    "WhatsApp",
    "WPP",
    "Implantação",
    "Reunião",
    "Acomp.",
    "Acompanhamento"
  ]
};

function normalizarTextoSimples(texto) {
  return (texto || "")
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function escaparRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function limparTituloParaCliente(titulo) {
  var texto = titulo || "";

  // 1. Remove extensão de arquivo (.mp4, .mkv, etc.)
  texto = texto.replace(/\.[a-z0-9]{2,4}$/i, "");

  // 2. Remove sufixo automático de data/gravação do Google Meet
  texto = texto.replace(/\s*-\s*\d{4}[\/\-]\d{2}[\/\-]\d{2}.*$/i, "");
  texto = texto.replace(/\s*\(\d{4}[\/\-]\d{2}[\/\-]\d{2}.*$/i, "");
  texto = texto.replace(/\s*-\s*(Recording|Grava[çc][ãa]o)$/i, "");

  // 3. Remove " e Nome do Analista" ou "- Nome do Analista" do final (dinâmico para qualquer analista)
  var analista = escaparRegex((CONFIG_USUARIO.nomeAnalista || "").trim());
  texto = texto.replace(/^(.+)\s+e\s+[^\-–|/]+$/i, "$1");
  if (analista) {
    var regexAnalista = new RegExp("\\s*(?:e|-|–|\\|)\\s*" + analista + ".*$", "i");
    texto = texto.replace(regexAnalista, "");
  }

  // 4. Remove todos os prefixos da lista (do maior para o menor, repetindo se houver mais de um)
  var listaPrefixos = (CONFIG_USUARIO.prefixosIgnorar || []).slice().sort(function(a, b) {
    return b.length - a.length;
  });

  var mudou = true;
  while (mudou) {
    mudou = false;
    for (var i = 0; i < listaPrefixos.length; i++) {
      var pref = escaparRegex(listaPrefixos[i]);
      var antes = texto;

      var regexInicio = new RegExp("^(?:da|do|de|sobre)?\\s*" + pref + "(?:\\s*[-–:|/]\\s*|\\s+)", "i");
      texto = texto.replace(regexInicio, "");

      var regexFim = new RegExp("(?:\\s*[-–:|/]\\s*|\\s+)(?:da|do|de|sobre)?\\s*" + pref + "$", "i");
      texto = texto.replace(regexFim, "");

      if (texto !== antes) {
        mudou = true;
      }
    }
  }

  // 5. Limpa traços e espaços sobrando nas pontas
  texto = texto.replace(/^[\s\-–:|/]+|[\s\-–:|/]+$/g, "").replace(/\s{2,}/g, " ");
  return texto.trim();
}

function resolverNomeGrupoWpp(nomeOriginal) {
  if (!nomeOriginal) return "";
  var nomeLimpo = limparTituloParaCliente(nomeOriginal);
  var nomeLower = nomeLimpo.toLowerCase();
  var mapa = CONFIG_USUARIO.apelidosGruposWpp || {};

  for (var chave in mapa) {
    if (mapa.hasOwnProperty(chave)) {
      if (nomeLower.indexOf(chave.toLowerCase()) !== -1) {
        return mapa[chave];
      }
    }
  }
  return nomeLimpo;
}

// =================================================================
// 🔌 CONECTOR PADRÃO HUBSPOT
// =================================================================
function chamarHubSpot(method, url, payload) {
  var options = {
    method: method.toLowerCase(),
    headers: {
      "Authorization": "Bearer " + CONFIG_USUARIO.tokenHubspot,
      "Content-Type": "application/json"
    },
    muteHttpExceptions: true
  };

  if (payload) {
    options.payload = JSON.stringify(payload);
  }

  var response = UrlFetchApp.fetch(url, options);
  var code = response.getResponseCode();

  if (code >= 200 && code < 300) {
    return JSON.parse(response.getContentText());
  } else {
    Logger.log("⚠️ Erro HubSpot (" + code + "): " + response.getContentText());
    return null;
  }
}

function eventoEhOrganizadoPeloUsuario(evento, calendario) {
  var criadores = (typeof evento.getCreators === "function") ? (evento.getCreators() || []) : [];
  if (!criadores || criadores.length === 0) {
    return true;
  }

  var candidatosEmail = [];
  if (CONFIG_USUARIO.emailAnalista) candidatosEmail.push(CONFIG_USUARIO.emailAnalista);
  try {
    var emailSessao = Session.getActiveUser().getEmail();
    if (emailSessao) candidatosEmail.push(emailSessao);
  } catch (e) {}
  if (calendario && calendario.getId && calendario.getId() !== "primary") {
    candidatosEmail.push(calendario.getId());
  }

  var emailsNorm = candidatosEmail
    .map(function(em) { return normalizarTextoSimples(em); })
    .filter(Boolean);

  if (emailsNorm.length === 0) {
    return true;
  }

  return criadores.some(function(criador) {
    var cNorm = normalizarTextoSimples(criador);
    return emailsNorm.indexOf(cNorm) !== -1;
  });
}

// =================================================================
// 📲 WHATSAPP - CONFIRMAÇÃO UNIVERSAL DE REUNIÕES (SEG A SEX)
// =================================================================
function verificarReunioesParaConfirmarWpp() {
  var agora = new Date();
  var diaSemana = agora.getDay(); // 0 = Domingo, 6 = Sábado

  if (diaSemana === 0 || diaSemana === 6) {
    Logger.log("📅 Fim de semana. Verificação pausada.");
    return;
  }

  var minAntes = CONFIG_USUARIO.minutosAntesReuniao || 30;
  var minMaximo = minAntes + 15; // Ex: busca reuniões que começam entre 5 e 45 minutos
  var inicioJanela = new Date(agora.getTime() + 5 * 60 * 1000);
  var fimJanela = new Date(agora.getTime() + minMaximo * 60 * 1000);

  var idAgenda = CONFIG_USUARIO.idAgenda || "primary";
  var calendario = (idAgenda === "primary")
    ? CalendarApp.getDefaultCalendar()
    : CalendarApp.getCalendarById(idAgenda);

  if (!calendario) {
    Logger.log("⚠️ Agenda não encontrada para o ID: " + idAgenda);
    return;
  }

  var eventos = calendario.getEvents(inicioJanela, fimJanela);
  if (!eventos || eventos.length === 0) {
    Logger.log("⏳ Nenhuma reunião começando entre 5 e " + minMaximo + " minutos.");
    return;
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    Logger.log("⏳ Outro processo está usando a fila agora. Tentará na próxima execução.");
    return;
  }

  try {
    var props = PropertiesService.getScriptProperties();
    var idsProcessados = JSON.parse(props.getProperty("IDS_REUNIOES_WPP") || "[]");
    var filaPendentes = JSON.parse(props.getProperty("FILA_CONFIRMACOES_WPP") || "[]");

    var palavrasIgnorar = [
      "break", "almoço", "almoco", "interno", "interna",
      "stand up", "standup", "webinar", "papo de produto",
      "1:1", "daily", "weekly", "férias", "ferias", "folga", "bloqueio",
      "foco", "pessoal", "médico", "medico", "dentista"
    ];

    for (var i = 0; i < eventos.length; i++) {
      var evento = eventos[i];
      if (evento.isAllDayEvent()) continue;

      var inicioEvento = evento.getStartTime();
      var chaveUnicaEvento = evento.getId() + "_" + inicioEvento.getTime();

      var diffMinutos = (inicioEvento.getTime() - agora.getTime()) / (1000 * 60);
      if (diffMinutos < 5 || diffMinutos > minMaximo) continue;

      if (idsProcessados.indexOf(chaveUnicaEvento) !== -1) continue;

      var titulo = evento.getTitle() || "";
      var tituloLower = normalizarTextoSimples(titulo);
      var descricao = evento.getDescription() || "";

      var ehBloqueio = palavrasIgnorar.some(function(p) {
        return tituloLower.indexOf(normalizarTextoSimples(p)) !== -1;
      });
      if (ehBloqueio) continue;

      if (ehReuniaoInterna(titulo, "")) {
        Logger.log("⏭️ Reunião interna ignorada: " + titulo);
        continue;
      }

      if (CONFIG_USUARIO.apenasQuandoForOrganizador !== false && !eventoEhOrganizadoPeloUsuario(evento, calendario)) {
        Logger.log("📩 Convite/acompanhamento (não sou organizador), ignorando: " + titulo);
        continue;
      }

      // Busca convidado externo (opcional: se não tiver e-mail na agenda, usa o título do evento)
      var convidados = evento.getGuestList();
      var emailCliente = "";
      var nomeConvidado = "";
      var dominioInterno = normalizarTextoSimples(CONFIG_USUARIO.dominioInterno || "@empresa");

      for (var j = 0; j < convidados.length; j++) {
        var email = normalizarTextoSimples(convidados[j].getEmail() || "");
        if (
          email &&
          (!dominioInterno || email.indexOf(dominioInterno) === -1) &&
          email.indexOf("resource.calendar.google.com") === -1
        ) {
          emailCliente = email;
          nomeConvidado = convidados[j].getName() || "";
          break;
        }
      }

      var dadosHubspot = emailCliente
        ? buscarDadosClienteParaWpp(emailCliente)
        : { nome: "", empresa: "", telefone: "" };

      var nomeBruto = extrairNomeEmpresaDoTitulo(titulo) || extrairEmpresaDaDescricao(descricao) || dadosHubspot.empresa;
      var nomeEmpresa = resolverNomeGrupoWpp(nomeBruto);

      if (!nomeEmpresa || nomeEmpresa.length < 2) continue;

      var horaFormatada = Utilities.formatDate(inicioEvento, "America/Sao_Paulo", "HH:mm");
      var horaNum = parseInt(Utilities.formatDate(inicioEvento, "America/Sao_Paulo", "H"), 10);
      var saudacao = horaNum >= 12 ? "boa tarde" : "bom dia";

      var linkMeet = extrairLinkReuniao(evento, descricao);
      var telefoneCliente = dadosHubspot.telefone || "";
      var nomeContato = resolverNomeGrupoWpp(dadosHubspot.nome || nomeConvidado || "Cliente");

      var mensagemPronta = gerarMensagemConfirmacaoGemini(
        saudacao,
        horaFormatada,
        titulo,
        descricao,
        linkMeet
      );

      var jaNaFila = filaPendentes.some(function(item) { return item.id === chaveUnicaEvento; });
      if (!jaNaFila) {
        filaPendentes.push({
          id: chaveUnicaEvento,
          tipo: "CONFIRMACAO",
          horario: horaFormatada,
          titulo: titulo,
          empresa: nomeEmpresa,
          nomeContato: nomeContato,
          telefone: telefoneCliente,
          mensagem: mensagemPronta
        });
      }

      idsProcessados.push(chaveUnicaEvento);
      if (idsProcessados.length > 150) idsProcessados.shift();

      Logger.log("✅ Confirmação preparada (" + CONFIG_USUARIO.nomeAnalista + "): " + nomeEmpresa + " às " + horaFormatada);
    }

    props.setProperty("IDS_REUNIOES_WPP", JSON.stringify(idsProcessados));
    props.setProperty("FILA_CONFIRMACOES_WPP", JSON.stringify(filaPendentes));
  } finally {
    lock.releaseLock();
  }
}

function extrairLinkReuniao(evento, descricao) {
  var local = (evento.getLocation() || "").trim();
  if (local.indexOf("http") === 0) return local;

  var matchSegue = descricao.match(/Segue o link:\s*(https?:\/\/[^\s<]+)/i);
  if (matchSegue) return matchSegue[1].trim();

  var matchMeet = descricao.match(/https:\/\/meet\.google\.com\/[a-z-]+/i);
  if (matchMeet) return matchMeet[0].trim();

  if (CONFIG_USUARIO.linkMeetPadrao && CONFIG_USUARIO.linkMeetPadrao.indexOf("http") === 0 && CONFIG_USUARIO.linkMeetPadrao.indexOf("seu-link-fixo") === -1 && CONFIG_USUARIO.linkMeetPadrao.indexOf("exemplo-sala") === -1) {
    return CONFIG_USUARIO.linkMeetPadrao;
  }

  return "";
}

function extrairEmpresaDaDescricao(descricao) {
  if (!descricao) return "";
  var textoLimpo = descricao.replace(/<[^>]*>/g, "\n");
  var match = textoLimpo.match(/Company Name:\s*([^\n\r]+)/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return "";
}

function extrairNomeEmpresaDoTitulo(titulo) {
  return limparTituloParaCliente(titulo);
}

function buscarDadosClienteParaWpp(emailCliente) {
  var resultado = { nome: "", empresa: "", telefone: "" };
  try {
    var urlContactSearch = "https://api.hubapi.com/crm/v3/objects/contacts/search";
    var payloadContact = {
      filterGroups: [{ filters: [{ propertyName: "email", operator: "EQ", value: emailCliente }] }],
      properties: ["firstname", "lastname", "phone", "mobilephone", "company"]
    };

    var resp = chamarHubSpot("POST", urlContactSearch, payloadContact);
    if (resp && resp.results && resp.results.length > 0) {
      var contact = resp.results[0];
      var p = contact.properties || {};
      resultado.nome = ((p.firstname || "") + " " + (p.lastname || "")).trim();
      resultado.telefone = p.mobilephone || p.phone || "";
      resultado.empresa = p.company || "";

      var urlAssoc = "https://api.hubapi.com/crm/v3/objects/contacts/" + contact.id + "/associations/companies";
      var respAssoc = chamarHubSpot("GET", urlAssoc, null);
      if (respAssoc && respAssoc.results && respAssoc.results.length > 0) {
        var companyId = respAssoc.results[0].id;
        var respComp = chamarHubSpot("GET", "https://api.hubapi.com/crm/v3/objects/companies/" + companyId + "?properties=name", null);
        if (respComp && respComp.properties && respComp.properties.name) {
          resultado.empresa = respComp.properties.name;
        }
      }
    }
  } catch (e) {
    Logger.log("⚠️ Erro ao buscar contato/empresa no HubSpot para WPP: " + e.message);
  }
  return resultado;
}

function gerarMensagemConfirmacaoGemini(saudacao, horario, titulo, descricao, linkMeet) {
  var saudacaoCap = saudacao.charAt(0).toUpperCase() + saudacao.slice(1);
  var horarioFormatado = horario.replace(":", "h");

  var texto = saudacaoCap + "! Tudo bem? 😊\n\n" +
              "Passando para confirmar nossa reunião de hoje, às " + horarioFormatado + " (horário de Brasília). Podemos confirmar?\n\n" +
              (linkMeet ? "🔗 Acesse a sala pelo link: " + linkMeet + "\n\n" : "") +
              "Esse horário foi reservado especialmente para você. Caso surja algum imprevisto, peço que me avise com antecedência.\n\n" +
              "⚠️ O tempo de tolerância para o início da reunião é de 10 minutos.\n\n" +
              "Qualquer dúvida, estou à disposição por aqui. 💙\n" +
              "Até breve! 😁";

  return texto;
}

var TERMOS_REUNIAO_INTERNA = [
  "reuniao interna",
  "alinhamento interno",
  "sincronizacao interna",
  "retrospectiva",
  "planning",
  "treinamento interno"
];

function ehReuniaoInterna(tituloEvento, empresa) {
  var texto = normalizarTextoSimples((tituloEvento || "") + " " + (empresa || ""));
  if (!texto) return false;

  for (var i = 0; i < TERMOS_REUNIAO_INTERNA.length; i++) {
    var termoNorm = normalizarTextoSimples(TERMOS_REUNIAO_INTERNA[i]);
    if (termoNorm && texto.indexOf(termoNorm) !== -1) {
      return true;
    }
  }
  return false;
}

// Função pontual para remover da fila um item de acompanhamento/cancelado sem bloquear outros termos
function removerItemPontualDaFila(termoOpcional) {
  var alvo = normalizarTextoSimples(termoOpcional || "exemplo");
  if (!alvo) {
    Logger.log("⚠️ Informe um termo para remover da fila.");
    return;
  }

  var props = PropertiesService.getScriptProperties();
  var todas = props.getProperties();
  var chaves = Object.keys(todas);
  var totalRemovidos = 0;

  for (var i = 0; i < chaves.length; i++) {
    var chave = chaves[i];
    var valorRaw = todas[chave];
    if (!valorRaw) continue;

    try {
      var parsed = JSON.parse(valorRaw);
      if (Array.isArray(parsed)) {
        var antes = parsed.length;
        var filtrada = parsed.filter(function(item) {
          if (!item) return false;
          var textoItem = typeof item === "string"
            ? item
            : [item.id || "", item.titulo || "", item.empresa || "", item.mensagem || ""].join(" ");
          return normalizarTextoSimples(textoItem).indexOf(alvo) === -1;
        });

        if (filtrada.length !== antes) {
          props.setProperty(chave, JSON.stringify(filtrada));
          var removidosAqui = antes - filtrada.length;
          totalRemovidos += removidosAqui;
          Logger.log("🗑️ Chave '" + chave + "': removidos " + removidosAqui + " item(ns) com '" + alvo + "'. Restam " + filtrada.length + ".");
        }
      }
    } catch (e) {
      // Ignora chaves que não são JSON de array
    }
  }

  Logger.log("✅ Remoção pontual concluída para '" + alvo + "'. Total removido: " + totalRemovidos);
}

function limparInternosDaFilaWpp() {
  var props = PropertiesService.getScriptProperties();
  var fila = JSON.parse(props.getProperty("FILA_CONFIRMACOES_WPP") || "[]");
  var antes = fila.length;

  fila = fila.filter(function(item) {
    if (!item) return false;
    return !ehReuniaoInterna(item.titulo, item.empresa);
  });

  props.setProperty("FILA_CONFIRMACOES_WPP", JSON.stringify(fila));
  Logger.log("🧹 Removidos " + (antes - fila.length) + " item(ns) interno(s). Restam " + fila.length + ".");
}

function limparInternosEmTodasAsPropriedades() {
  var props = PropertiesService.getScriptProperties();
  var todas = props.getProperties();
  var chaves = Object.keys(todas);
  var totalRemovidos = 0;

  for (var i = 0; i < chaves.length; i++) {
    var chave = chaves[i];
    var valorRaw = todas[chave];
    if (!valorRaw) continue;

    try {
      var parsed = JSON.parse(valorRaw);
      if (Array.isArray(parsed)) {
        var antes = parsed.length;
        var filtrada = parsed.filter(function(item) {
          if (!item) return false;
          if (typeof item === "string") {
            return !ehReuniaoInterna(item, "");
          }
          var textoItem = [
            item.titulo || "",
            item.empresa || "",
            item.mensagem || "",
            item.nomeArquivo || ""
          ].join(" ");
          return !ehReuniaoInterna(textoItem, "");
        });

        if (filtrada.length !== antes) {
          props.setProperty(chave, JSON.stringify(filtrada));
          var removidosAqui = antes - filtrada.length;
          totalRemovidos += removidosAqui;
          Logger.log("🧹 Chave '" + chave + "': removidos " + removidosAqui + " item(ns). Restam " + filtrada.length + ".");
        }
      }
    } catch (e) {
      // Ignora propriedades que não são JSON de array (ex: tokens, IDs simples)
    }
  }

  Logger.log("✅ Varredura finalizada. Total de itens internos removidos em todas as filas: " + totalRemovidos);
}

// =================================================================
// 🌐 PONTE COM A EXTENSÃO DO CHROME
// =================================================================
function doGet(e) {
  var lock = LockService.getScriptLock();
  lock.tryLock(10000);

  try {
    var props = PropertiesService.getScriptProperties();
    var fila = JSON.parse(props.getProperty("FILA_CONFIRMACOES_WPP") || "[]");

    var filaValida = fila.filter(function(item) { return item && item.id && item.empresa; });
    if (filaValida.length !== fila.length) {
      fila = filaValida;
      props.setProperty("FILA_CONFIRMACOES_WPP", JSON.stringify(fila));
    }

    if (e && e.parameter && e.parameter.action === "concluir" && e.parameter.id) {
      var idConcluido = e.parameter.id;
      fila = fila.filter(function(item) { return item.id !== idConcluido; });
      props.setProperty("FILA_CONFIRMACOES_WPP", JSON.stringify(fila));
      return ContentService.createTextOutput(JSON.stringify({ status: "ok" })).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({
      pendentes: fila,
      autoEnviar: Boolean(CONFIG_USUARIO.autoEnviarWpp)
    })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function removerItemEspecificoDaFila() {
  removerItemPontualDaFila("exemplo");
}
