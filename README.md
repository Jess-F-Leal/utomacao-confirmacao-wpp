# Automação de Confirmação de Reuniões (Google Apps Script)

Script em Google Apps Script para monitorar eventos da agenda, filtrar reuniões internas, buscar dados de contato no CRM e montar uma fila de confirmações para envio via WhatsApp Web.

## Funcionalidades
- Janela configurável de antecedência antes do início da reunião.
- Filtro de reuniões internas, bloqueios de agenda e eventos sem organização própria.
- Limpeza de prefixos/sufixos do título e mapeamento de nomes de grupos.
- Endpoint `doGet` para integração com extensão do navegador e marcação de itens concluídos.

## Configuração
1. Copie o código para um projeto no **Google Apps Script**.
2. Preencha os campos de `CONFIG_USUARIO` (chaves de API, domínio interno, mapeamentos e preferências).
3. Execute uma vez manualmente para autorizar as permissões do Google e configure um acionador de tempo para `verificarReunioesParaConfirmarWpp`.
