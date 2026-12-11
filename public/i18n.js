/* Idioma do app: português (padrão) e English. Carregado antes do script principal.
   O app escreve os textos em português; aqui eles são traduzidos na tela, por texto exato (EN)
   ou por regra (textos com valores). O que não está no dicionário continua em português. */
(function () {
  var KEY = 'flexLang';
  var lang = 'pt';
  try { var s = localStorage.getItem(KEY); if (s === 'en' || s === 'pt') lang = s; } catch (e) {}

  var EN = {
    /* cabeçalho, avisos, instalação */
    'Ajuda': 'Help', 'Sair': 'Sign out', 'resposta nova': 'new reply',
    'Sem conexão. O saldo pode estar desatualizado.': 'No connection. Your balance may be out of date.',
    'Não foi possível carregar o login. Verifique a conexão e recarregue.': 'Could not load sign-in. Check your connection and reload.',
    'Instale o Flex': 'Install Flex',
    'Abra direto da tela inicial, em tela cheia.': 'Open it from your home screen, full screen.',
    'Toque em Compartilhar e depois em “Adicionar à Tela de Início”.': 'Tap Share, then “Add to Home Screen”.',
    'Instalar': 'Install', 'Fechar': 'Close',
    /* entrar */
    'Seu dólar, na sua carteira.': 'Your dollars, in your wallet.',
    'Só você controla a chave. Faça render num cofre e resgate quando quiser, sujeito à liquidez do cofre.': 'Only you control the key. Put it to work in a vault and withdraw whenever you like, subject to the vault\'s liquidity.',
    'Resgate quando quiser, sujeito à liquidez do cofre.': 'Withdraw whenever you like, subject to the vault\'s liquidity.',
    'Resgate quando quiser, sujeito à liquidez do cofre. A taxa varia e não é garantida.': 'Withdraw whenever you like, subject to the vault\'s liquidity. The rate varies and is not guaranteed.',
    'E-mail': 'Email', 'Senha': 'Password', 'Sua senha': 'Your password', 'voce@exemplo.com': 'you@example.com',
    'Entrar': 'Sign in', 'Criar conta': 'Create account', 'ou': 'or', 'Continuar com Google': 'Continue with Google',
    'Esqueci minha senha': 'Forgot my password',
    'E-mail ou senha incorretos.': 'Incorrect email or password.',
    'E-mail inválido.': 'Invalid email.',
    'Este e-mail já tem conta. Use Entrar.': 'This email already has an account. Use Sign in.',
    'Senha fraca: use pelo menos 6 caracteres.': 'Weak password: use at least 6 characters.',
    'Informe a senha.': 'Enter your password.',
    'Muitas tentativas. Aguarde um pouco e tente de novo.': 'Too many attempts. Wait a moment and try again.',
    'Sem conexão. Verifique a internet.': 'No connection. Check your internet.',
    'O navegador bloqueou a janela do Google. Libere pop-ups e tente de novo.': 'Your browser blocked the Google window. Allow pop-ups and try again.',
    'Domínio não autorizado no Firebase (Authentication > Settings > Authorized domains).': 'Domain not authorized in Firebase (Authentication > Settings > Authorized domains).',
    'Método de login não ativado no Firebase.': 'Sign-in method not enabled in Firebase.',
    'Não foi possível entrar. Tente novamente.': 'Could not sign in. Please try again.',
    'Digite seu e-mail acima para receber o link.': 'Enter your email above to get the link.',
    'Enviamos um link para redefinir a senha, se o e-mail tiver conta.': 'We sent a password reset link, if that email has an account.',
    /* início */
    'Ative sua carteira': 'Activate your wallet', 'Ativar carteira': 'Activate wallet',
    'A carteira ainda não está configurada.': 'The wallet is not set up yet.',
    'Para ver seu saldo e começar a render, ative sua carteira. Leva um minuto.': 'To see your balance and start earning, activate your wallet. It takes a minute.',
    'Não foi possível carregar a carteira agora. Verifique a conexão e tente de novo.': 'Could not load the wallet right now. Check your connection and try again.',
    'Tentar de novo': 'Try again',
    'Seu saldo total': 'Your total balance', 'ETH para taxas de rede': 'ETH for network fees', 'Rendendo': 'Earning', 'Na carteira': 'In wallet', 'Taxa ao ano': 'Yearly rate',
    'Cofre Morpho na Base': 'Morpho vault on Base', 'USDC na rede Base': 'USDC on the Base network', 'USDC e ETH para taxas de rede na Base': 'USDC and ETH for network fees on Base',
    'Comece em Depositar: envie USDC e um pouco de ETH, pela rede Base, para a sua carteira.': 'Start in Deposit: send USDC and a little ETH, on the Base network, to your wallet.',
    'Últimas movimentações': 'Recent activity',
    'Quando você depositar ou resgatar, aparece aqui.': 'When you deposit or withdraw, it shows up here.',
    'Não foi possível carregar o histórico agora. Veja no explorador abaixo.': 'Could not load the history right now. See it on the explorer below.',
    'Carregando…': 'Loading…',
    'Ver tudo no explorador': 'View all on the explorer',
    'Recebido': 'Received', 'Enviado': 'Sent', 'Depositado no cofre': 'Deposited in the vault',
    'Resgatado do cofre': 'Withdrawn from the vault', 'Movimentação': 'Activity',
    'Média de 7 dias · variável': '7-day average · variable', 'Variável, não garantida': 'Variable, not guaranteed', 'Variável': 'Variable',
    /* render */
    'Cofre Steakhouse Prime USDC · Morpho': 'Steakhouse Prime USDC vault · Morpho',
    'Seu saldo no cofre': 'Your vault balance', 'Ver o cofre': 'View the vault', 'Taxa no Morpho': 'Rate on Morpho',
    'Depositar no cofre': 'Deposit into the vault', 'Na carteira:': 'In wallet:',
    'Valor em USDC para depositar': 'Amount in USDC to deposit', 'Valor em USDC para resgatar': 'Amount in USDC to withdraw',
    'Tudo': 'All', '0,00': '0.00',
    'Você assina cada passo na sua carteira e paga a taxa da rede em ETH, na Base.': 'You sign each step in your wallet and pay the network fee in ETH, on Base.',
    'Resgatar': 'Withdraw', 'Disponível agora:': 'Available now:', 'Resgatar para a carteira': 'Withdraw to wallet',
    'Como funciona e riscos': 'How it works and risks',
    'Sua carteira está sem ETH para pagar a taxa de rede (centavos de dólar por operação). Envie cerca de US$ 1 em ETH, pela rede Base, para o endereço da aba Depositar. Sem isso, depósito e resgate não funcionam.': 'Your wallet has no ETH to pay the network fee (cents of a dollar per operation). Send about US$ 1 in ETH, on the Base network, to the address in the Deposit tab. Without it, deposits and withdrawals will not work.',
    'Passo 1: autorize o USDC na sua carteira…': 'Step 1: authorize USDC in your wallet…',
    'Aguardando a confirmação da rede…': 'Waiting for network confirmation…',
    'Assinando o depósito…': 'Signing the deposit…', 'Assinando o resgate…': 'Signing the withdrawal…', 'Processando…': 'Processing…',
    'Depositando…': 'Depositing…', 'Resgatando…': 'Withdrawing…', 'Enviando…': 'Sending…',
    'Aguarde o carregamento dos saldos.': 'Wait for the balances to load.',
    'Falta ETH na carteira para pagar a taxa de rede. Envie cerca de US$ 1 em ETH (rede Base) pela aba Depositar.': 'Your wallet needs ETH to pay the network fee. Send about US$ 1 in ETH (Base network) in the Deposit tab.',
    'Depósito confirmado.': 'Deposit confirmed.',
    'Resgate confirmado. O USDC voltou para a sua carteira.': 'Withdrawal confirmed. The USDC is back in your wallet.',
    'Enviado, mas a rede ainda não confirmou. Confira o andamento:': 'Sent, but the network has not confirmed yet. Check the progress:',
    'Sua sessão da carteira expirou. Vá em Carteira e entre de novo com o código do e-mail.': 'Your wallet session expired. Go to Wallet and sign in again with the email code.',
    'Ver no explorador': 'View on the explorer',
    /* carteira */
    'Carregando sua carteira…': 'Loading your wallet…',
    'Carteira ainda não configurada': 'Wallet not set up yet',
    'Rede Base': 'Base network', 'Crie sua carteira': 'Create your wallet',
    'Uma carteira só sua, que você pode levar para qualquer lugar. Enviamos um código por e-mail para ativar.': 'A wallet that is only yours, that you can take anywhere. We email you a code to activate it.',
    'Enviar código': 'Send code', 'Código de 6 dígitos': '6-digit code',
    'Sua carteira': 'Your wallet', 'Copiar': 'Copy', 'Copiado': 'Copied', 'Selecione': 'Select',
    'ETH (taxas)': 'ETH (fees)', 'Atualizar saldos': 'Refresh balances',
    'Receber': 'Receive', 'Enviar USDC': 'Send USDC', 'Enviar': 'Send', 'Para o endereço': 'To address', 'Valor em USDC': 'Amount in USDC',
    'O Flex trabalha só com USDC na rede Base, mais um pouco de ETH para as taxas. Outras moedas enviadas pela Base ficam na sua carteira, mas o Flex não dá suporte a elas.': 'Flex works only with USDC on the Base network, plus a little ETH for fees. Other coins sent on Base stay in your wallet, but Flex does not support them.',
    'Você paga a taxa da rede em ETH, na Base. Envios não podem ser desfeitos.': 'You pay the network fee in ETH, on Base. Sends cannot be undone.',
    'Sua chave': 'Your key',
    'A chave é sua. Você pode exportá-la a qualquer momento e usar a mesma carteira em outro app.': 'The key is yours. You can export it at any time and use the same wallet in another app.',
    'Quem tiver a chave controla todo o saldo. Nunca envie para ninguém. O Flex não guarda a sua chave e não consegue recuperá-la: se você perder o acesso ao e-mail de login, só a chave exportada salva o seu dinheiro. Guarde uma cópia offline.': 'Whoever has the key controls the whole balance. Never send it to anyone. Flex does not store your key and cannot recover it: if you lose access to your login email, only the exported key saves your money. Keep an offline copy.',
    'Exportar chave privada': 'Export private key', 'Desconectar carteira deste aparelho': 'Disconnect wallet from this device',
    'Abrindo janela segura…': 'Opening secure window…',
    'Abrindo a janela segura da Coinbase. Isso leva alguns segundos.': 'Opening the secure Coinbase window. This takes a few seconds.',
    'Toque em “Copiar chave privada” acima.': 'Tap “Copy private key” above.',
    'Chave copiada. Cole em outra carteira, como a MetaMask, para conferir que é a mesma conta.': 'Key copied. Paste it into another wallet, such as MetaMask, to check it is the same account.',
    'Não foi possível exportar a chave.': 'Could not export the key.',
    'Digite seu e-mail.': 'Enter your email.', 'Enviando o código…': 'Sending the code…',
    'Criando sua carteira. Isso leva alguns segundos.': 'Creating your wallet. This takes a few seconds.',
    'Você precisa de um pouco de ETH na rede Base para pagar a taxa. Veja “Receber” acima.': 'You need a little ETH on the Base network to pay the fee. See “Receive” above.',
    'Você precisa de um pouco de ETH na rede Base para pagar as taxas. Veja “Depositar”.': 'You need a little ETH on the Base network to pay the fees. See “Deposit”.',
    'Enviando. Pode levar alguns segundos.': 'Sending. This can take a few seconds.',
    'Enviado.': 'Sent.',
    'Sua sessão da carteira expirou. Entre de novo com o código do e-mail.': 'Your wallet session expired. Sign in again with the email code.',
    'O cofre está com preço de cotas fora do normal agora. Por segurança, o depósito foi cancelado e nada foi movido. Tente mais tarde.': 'The vault share price looks abnormal right now. For safety the deposit was cancelled and nothing was moved. Try again later.',
    'USDC para outro endereço na Base': 'USDC to another address on Base',
    'Quanto já rendeu no mês': 'Earned this month',
    'Política de privacidade': 'Privacy policy',
    'Li e aceito os': 'I have read and accept the',
    'Termos de uso': 'Terms of use', 'e a': 'and the',
    'Para criar conta ou entrar com o Google, marque a caixa. Quem já tem conta com e-mail e senha pode entrar direto.': 'To create an account or sign in with Google, tick the box. If you already have an account with email and password, you can sign in directly.',
    'Marque a caixa para aceitar os Termos de uso e a Política de privacidade.': 'Tick the box to accept the Terms of use and the Privacy policy.',
    'Termos e privacidade': 'Terms and privacy',
    'Para continuar, leia e aceite os': 'To continue, read and accept the',
    'do Flex.': 'of Flex.',
    'Li e aceito': 'I have read and accept',
    'Não foi possível registrar o aceite agora. Tente de novo.': 'Could not record your acceptance right now. Try again.',
    'Excluir conta e dados': 'Delete account and data',
    'Ao excluir, apagamos do Flex:': 'When you delete, we erase from Flex:',
    'o seu login (e-mail e senha, ou conta Google);': 'your sign-in (email and password, or Google account);',
    'as suas conversas com o suporte;': 'your support conversations;',
    'o registro do seu aceite dos Termos.': 'the record of your acceptance of the Terms.',
    'O que não é apagado:': 'What is not erased:',
    'O seu dinheiro e o histórico na blockchain. São públicos e permanentes, e a carteira continua existindo na rede.': 'Your money and history on the blockchain. They are public and permanent, and the wallet keeps existing on the network.',
    'Os dados que a Coinbase guarda da carteira. Para isso, fale com a Coinbase.': 'The data Coinbase keeps about the wallet. For that, contact Coinbase.',
    'Registros técnicos de acesso da hospedagem, que expiram por conta própria.': 'Technical access logs of the hosting, which expire on their own.',
    'Você ainda tem dinheiro na carteira. Antes de excluir, resgate e envie o saldo para outra carteira sua, ou exporte e guarde a sua chave. Sem isso, você pode perder o acesso ao dinheiro.': 'You still have money in the wallet. Before deleting, withdraw and send the balance to another wallet of yours, or export and keep your key. Without that, you may lose access to the money.',
    'Entendo que isso não pode ser desfeito.': 'I understand this cannot be undone.',
    'Digite EXCLUIR para confirmar': 'Type DELETE to confirm',
    'EXCLUIR': 'DELETE',
    'Excluir minha conta e meus dados': 'Delete my account and data',
    'Senha incorreta.': 'Wrong password.',
    'Confirmação cancelada. Tente de novo.': 'Confirmation cancelled. Try again.',
    'Muitas tentativas. Aguarde um pouco e tente de novo.': 'Too many attempts. Wait a moment and try again.',
    'Seus dados foram apagados, mas não foi possível encerrar o login agora. Toque em excluir de novo.': 'Your data was erased, but the sign-in could not be closed right now. Tap delete again.',
    'Não foi possível excluir agora. Tente de novo.': 'Could not delete right now. Try again.',
    'Marque a caixa para confirmar.': 'Tick the box to confirm.',
    'Digite EXCLUIR para confirmar.': 'Type DELETE to confirm.',
    'Digite a sua senha.': 'Enter your password.',
    'Excluindo…': 'Deleting…',
    'Conta excluída. Os seus dados foram apagados.': 'Account deleted. Your data has been erased.',
    'Cancelar': 'Cancel',
    'A rede ainda estava processando a operação anterior. Aguarde alguns segundos e tente de novo. Nada foi perdido.': 'The network was still processing the previous operation. Wait a few seconds and try again. Nothing was lost.',
    'A carteira não respondeu agora. Aguarde um instante e toque em Enviar código de novo.': 'The wallet did not respond. Wait a moment and tap Send code again.',
    'Sem conexão ou bloqueio do navegador. Verifique a internet e tente de novo.': 'No connection, or blocked by the browser. Check your internet and try again.',
    'Algo deu errado. Tente de novo.': 'Something went wrong. Please try again.',
    /* depositar */
    'Depositar': 'Deposit', 'Rede': 'Network',
    'Carregando o endereço da sua carteira…': 'Loading your wallet address…',
    'Copiar endereço': 'Copy address', 'Endereço copiado': 'Address copied', 'Selecione e copie o endereço': 'Select and copy the address',
    'Envie só USDC pela rede Base. O Flex trabalha só com USDC (e um pouco de ETH para taxas): outras moedas enviadas pela Base ficam na sua carteira, mas o Flex não dá suporte a elas.': 'Send only USDC on the Base network. Flex works only with USDC (and a little ETH for fees): other coins sent on Base stay in your wallet, but Flex does not support them.',
    'Ver saldos na carteira': 'See balances in the wallet',
    'Ative sua carteira para ver o endereço de depósito. Leva um minuto.': 'Activate your wallet to see the deposit address. It takes a minute.',
    /* suporte */
    'Suporte Flex': 'Flex Support', 'Respondemos por aqui': 'We reply right here',
    'Compartilhar o endereço da minha carteira com a equipe': 'Share my wallet address with the team',
    'Escreva a sua mensagem…': 'Write your message…', 'Mensagem para o suporte': 'Message to support',
    'A equipe nunca pede sua chave privada, a senha nem o código do e-mail. Não envie esses dados aqui.': 'The team never asks for your private key, password or email code. Do not send them here.',
    'Equipe Flex': 'Flex Team', 'Assistente Flex': 'Flex Assistant',
    'Olá! Escolha um assunto abaixo ou escreva a sua mensagem. A equipe responde por aqui.': 'Hi! Pick a topic below or write your message. The team replies right here.',
    'Falar com a equipe': 'Talk to the team', 'Hoje': 'Today', 'Ontem': 'Yesterday', 'Lido': 'Read',
    'Recebemos a sua mensagem. A equipe responde aqui na conversa. Você também verá um aviso em Ajuda quando chegar a resposta.': 'We got your message. The team replies here in the chat. You will also see a notice on Help when the reply arrives.',
    'Entre na sua conta para falar com o suporte.': 'Sign in to talk to support.',
    'Não foi possível falar com o suporte agora.': 'Could not reach support right now.',
    'suporte ainda não configurado': 'support is not set up yet',
    'sessão inválida, entre novamente': 'invalid session, please sign in again',
    'não foi possível carregar as mensagens agora': 'could not load the messages right now',
    'mensagem inválida': 'invalid message',
    'não foi possível enviar agora, tente de novo': 'could not send right now, please try again',
    'Onde está meu dinheiro?': 'Where is my money?',
    'Na sua carteira e, se você depositou, no cofre. Tudo na rede Base. O Flex não guarda o seu dinheiro: os saldos são lidos da blockchain.': 'In your wallet and, if you deposited, in the vault. All on the Base network. Flex does not hold your money: balances are read from the blockchain.',
    'Preciso de ETH?': 'Do I need ETH?',
    'Como depositar?': 'How do I deposit?',
    'Em Depositar, copie o endereço da sua carteira e envie USDC pela rede Base. O foco do Flex é USDC (e ETH para taxas) na rede Base: outras moedas enviadas pela Base ficam na sua carteira, mas o Flex não dá suporte a elas. Você também precisa de um pouco de ETH na Base para a taxa. Depois, em Render, escolha quanto colocar para render.': 'In Deposit, copy your wallet address and send USDC on the Base network. Flex focuses on USDC (and ETH for fees) on the Base network: other coins sent on Base stay in your wallet, but Flex does not support them. You also need a little ETH on Base for the fee. Then, in Earn, choose how much to put to work.',
    'Resposta automática. A equipe também recebeu a sua mensagem e responde aqui se precisar.': 'Automatic reply. The team also received your message and will answer here if needed.',
    'Sim, para a taxa da rede (centavos de dólar por operação). Envie cerca de US$ 1 em ETH, pela rede Base, para o endereço da aba Depositar.': 'Yes, for the network fee (cents of a dollar per operation). Send about US$ 1 in ETH, on the Base network, to the address in the Deposit tab.',
    'Quanto rende?': 'How much does it earn?',
    'A taxa do cofre varia e não é garantida, e há risco de perda. Os detalhes estão em Render, em "Como funciona e riscos".': 'The vault rate varies and is not guaranteed, and there is a risk of loss. Details are in Render, under "How it works and risks".',
    'Como resgatar?': 'How do I withdraw?',
    'Em Render, use Resgatar. O USDC volta para a sua carteira, desde que o cofre tenha liquidez.': 'In Render, use Withdraw. The USDC goes back to your wallet, as long as the vault has liquidity.',
    'Enviei outra moeda': 'I sent another coin',
    'Se foi pela rede Base, a moeda continua na sua carteira, mas o Flex só dá suporte a USDC e ETH. Para tirá-la de lá, abra Carteira, toque em “Exportar chave privada” e importe a chave em outra carteira, como a MetaMask. Guarde a chave com cuidado e nunca a envie a ninguém. Se foi por outra rede, conte aqui, com o endereço da transação, e a equipe olha. Não há garantia de recuperação.': 'If it was on the Base network, the coin is still in your wallet, but Flex only supports USDC and ETH. To take it out, open Wallet, tap “Export private key” and import the key into another wallet, such as MetaMask. Keep the key safe and never send it to anyone. If it was on another network, tell us here, with the transaction address, and the team will look. Recovery is not guaranteed.',
    'Perdi meu e-mail': 'I lost access to my email',
    'Só a chave privada exportada recupera a carteira. Se você exportou, guarde-a. Se não, fale com a equipe.': 'Only the exported private key recovers the wallet. If you exported it, keep it safe. If not, talk to the team.',
    'E o Pix?': 'What about Pix?',
    'Ainda não está disponível. Quando estiver, aparece na aba Pix.': 'Not available yet. When it is, it will show up in the Pix tab.',
    /* pix */
    'Ainda não está disponível. Quando estiver, aparece aqui.': 'Not available yet. When it is, it will show up here.',
    'Depositar por Pix': 'Deposit with Pix', 'Reais viram USDC direto na sua carteira.': 'Reais become USDC straight in your wallet.',
    'Sacar para o Pix': 'Withdraw to Pix', 'USDC vira reais na sua chave Pix.': 'USDC becomes reais on your Pix key.',
    'Enquanto isso': 'In the meantime',
    'Resgate do cofre para a carteira em Render. Da carteira, você envia o USDC para onde quiser.': 'Withdraw from the vault to your wallet in Render. From the wallet, you can send the USDC anywhere.',
    'Ir para Render': 'Go to Render', 'Ir para Carteira': 'Go to Wallet',
    /* navegação */
    'Início': 'Home', 'Carteira': 'Wallet', 'Principal': 'Main',
    /* mensagens do núcleo da carteira */
    'Peça o código primeiro.': 'Request the code first.',
    'A rede recusou a operação. Nada foi movido.': 'The network rejected the operation. Nothing was moved.',
    'A rede está demorando para confirmar. Veja o status no explorador e atualize depois.': 'The network is taking a while to confirm. Check the status on the explorer and refresh later.',
    'A transação falhou na rede.': 'The transaction failed on the network.',
    'Não foi possível ler seus saldos agora.': 'Could not read your balances right now.',
    'Quanto já rendeu no total': 'Total earned',
    'Endereço de destino inválido.': 'Invalid destination address.',
    'Esse endereço não pode receber USDC com segurança. Confira o destino.': 'This address cannot safely receive USDC. Check the destination.',
    'Valor inválido. Use no máximo 6 casas decimais.': 'Invalid amount. Use at most 6 decimal places.',
    'Valor inválido.': 'Invalid amount.',
    'Digite um valor maior que zero.': 'Enter an amount greater than zero.',
    'Saldo de USDC insuficiente.': 'Insufficient USDC balance.',
    'Saldo de USDC insuficiente na carteira.': 'Insufficient USDC balance in the wallet.',
    'Carteira não encontrada. Entre de novo.': 'Wallet not found. Sign in again.',
    'Carteira não encontrada.': 'Wallet not found.',
    'A rede recusou o envio. Confira o saldo e o endereço.': 'The network rejected the send. Check the balance and the address.',
    'O cofre não aceita esse valor agora (limite de capacidade).': 'The vault does not accept that amount right now (capacity limit).',
    'Você não tem saldo no cofre.': 'You have no balance in the vault.',
    'O cofre só consegue devolver parte do saldo agora. Resgate um valor menor.': 'The vault can only return part of the balance right now. Withdraw a smaller amount.',
    'A rede recusou a autorização do USDC. Nada foi movido.': 'The network rejected the USDC authorization. Nothing was moved.',
    'O cofre recusou o depósito agora. Seu USDC continua na carteira.': 'The vault rejected the deposit right now. Your USDC is still in your wallet.',
    'O cofre não conseguiu devolver esse valor agora (falta de liquidez). Tente um valor menor ou mais tarde.': 'The vault could not return that amount right now (lack of liquidity). Try a smaller amount or try later.'
  };

  /* Trechos com marcação (<b>…</b>) são traduzidos como bloco, pelo HTML interno. */
  var EN_HTML = {
    'Envie <b>USDC na rede Base</b> para o endereço acima. Mantenha também um pouco de ETH na Base para pagar as taxas, que custam centavos.': 'Send <b>USDC on the Base network</b> to the address above. Also keep a little ETH on Base to pay the fees, which cost cents.',
    'Envie <b>USDC</b> ou <b>ETH</b> na rede Base para o endereço da sua carteira:': 'Send <b>USDC</b> or <b>ETH</b> on the Base network to your wallet address:',
    'Seu USDC é emprestado a mercados da <b>Morpho</b>, escolhidos pela <b>Steakhouse</b>, que gerencia o cofre. O que rende é o juro pago por quem toma emprestado.': 'Your USDC is lent to <b>Morpho</b> markets, chosen by <b>Steakhouse</b>, which manages the vault. What it earns is the interest paid by borrowers.',
    'A taxa <b>varia todo dia</b> e não é garantida. Não é poupança nem renda fixa.': 'The rate <b>changes every day</b> and is not guaranteed. It is not a savings account or fixed income.',
    '<b>Riscos:</b> falha no contrato, erro de quem gerencia o cofre, calote de tomadores e falta de liquidez. Se muita gente resgatar ao mesmo tempo, pode ser preciso esperar.': '<b>Risks:</b> contract failure, mistakes by whoever manages the vault, borrower defaults and lack of liquidity. If many people withdraw at the same time, you may have to wait.',
    'Ninguém garante o seu dinheiro, nem o Flex nem a Coinbase. O Flex não guarda nem move nada: cada operação é assinada por você.': 'Nobody guarantees your money, neither Flex nor Coinbase. Flex does not hold or move anything: every operation is signed by you.',
    'Falta colar o Project ID da Coinbase no arquivo <b>wallet-config.js</b> e liberar o domínio do app no painel da Coinbase.': 'The Coinbase Project ID still needs to be pasted into <b>wallet-config.js</b> and the app domain allowed in the Coinbase dashboard.',
    'Você já tem saldo e ainda não exportou a sua chave. <button class="link" data-go="carteira" type="button" style="padding:0;min-height:0">Fazer o backup agora</button>': 'You already have a balance and have not exported your key yet. <button class="link" data-go="carteira" type="button" style="padding:0;min-height:0">Back up now</button>',
    '<b>Instale o Flex</b><br><small>Toque em Compartilhar e depois em “Adicionar à Tela de Início”.</small>': '<b>Install Flex</b><br><small>Tap Share, then “Add to Home Screen”.</small>'
  };

  /* Regras para textos com valores (nome, número, endereço). */
  var RULES = [
    [/^Enviamos um código para (.+)\.$/, function (m) { return 'We sent a code to ' + m[1] + '.'; }],
    [/^Passo (\d+) de (\d+): (.+)$/, function (m) { return 'Step ' + m[1] + ' of ' + m[2] + ': ' + tr(m[3]); }],
    [/^Não foi possível carregar a carteira: (.+)$/, function (m) { return 'Could not load the wallet: ' + tr(m[1]); }],
    [/^(.*)1 USDC ≈ (.+) \(aprox\.\)$/, function (m) { return m[1] + '1 USDC ≈ ' + m[2] + ' (approx.)'; }],
    [/^Você tem só (.+) USDC no cofre\.$/, function (m) { return 'You only have ' + m[1] + ' USDC in the vault.'; }],
    [/^O cofre só consegue devolver (.+) USDC agora\.$/, function (m) { return 'The vault can only return ' + m[1] + ' USDC right now.'; }],
    [/^Envio mínimo de (.+)$/, function (m) { return 'Minimum send of ' + m[1]; }]
  ];

  var REV = {}, REVH = {};
  Object.keys(EN).forEach(function (k) { if (!(EN[k] in REV)) REV[EN[k]] = k; });
  Object.keys(EN_HTML).forEach(function (k) { REVH[EN_HTML[k]] = k; });

  function tr(s) {
    if (lang !== 'en' || typeof s !== 'string') return s;
    var t = s.trim(); if (!t) return s;
    var out = EN[t];
    if (out === undefined) for (var i = 0; i < RULES.length; i++) { var m = RULES[i][0].exec(t); if (m) { out = RULES[i][1](m); break; } }
    if (out === undefined) return s;
    return s.slice(0, s.indexOf(t)) + out + s.slice(s.indexOf(t) + t.length);
  }
  function back(s) { var t = s.trim(); return REV[t] !== undefined ? s.replace(t, REV[t]) : s; }

  var recs = new WeakMap();           /* nó/elemento/atributo → {pt, en, shown} */
  var SKIP = { SCRIPT: 1, STYLE: 1, CODE: 1, TEXTAREA: 1 };
  var ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];

  /* Troca o valor guardado em (get/set) para o idioma atual; toda troca fica registrada para poder voltar. */
  function sync(holder, cur, get, set, html) {
    var rec = holder.rec;
    if (rec && cur === rec.shown) {
      var want = lang === 'en' ? rec.en : rec.pt;
      if (want !== cur) { set(want); rec.shown = want; }
      return;
    }
    var fresh, pt, en;
    if (lang === 'en') { fresh = html ? (EN_HTML[cur.trim()] !== undefined ? EN_HTML[cur.trim()] : cur) : tr(cur); pt = cur; en = fresh; }
    else { fresh = html ? (REVH[cur.trim()] !== undefined ? REVH[cur.trim()] : cur) : back(cur); pt = fresh; en = cur; }
    if (fresh === cur) { holder.rec = null; return; }
    holder.rec = { pt: pt, en: en, shown: fresh };
    set(fresh);
  }
  function holderFor(obj, name) { var h = recs.get(obj); if (!h) { h = {}; recs.set(obj, h); } return name ? (h[name] || (h[name] = {})) : h; }
  function setText(n) {
    var h = holderFor(n);
    sync(h, n.nodeValue, null, function (v) { n.nodeValue = v; }, false);
  }
  function setAttr(el, a) {
    var cur = el.getAttribute(a); if (cur === null) return;
    sync(holderFor(el, a), cur, null, function (v) { el.setAttribute(a, v); }, false);
  }
  function setHtml(el) {
    sync(holderFor(el, '#html'), el.innerHTML, null, function (v) { el.innerHTML = v; }, true);
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { if (!(root.parentNode && root.parentNode.closest && root.parentNode.closest('[data-notr]'))) setText(root); return; }
    if (root.nodeType !== 1 || root.hasAttribute('data-notr')) return;
    for (var i = 0; i < ATTRS.length; i++) if (root.hasAttribute(ATTRS[i])) setAttr(root, ATTRS[i]);
    if (SKIP[root.tagName]) return;
    if (root.hasAttribute('data-h')) { setHtml(root); return; }
    for (var c = root.firstChild; c; c = c.nextSibling) walk(c);
  }

  var obs = null;
  function start() {
    if (obs || !window.MutationObserver) return;
    obs = new MutationObserver(function (list) {
      obs.disconnect();
      try {
        list.forEach(function (m) {
          if (m.type === 'childList') m.addedNodes.forEach(function (n) { var p = n.nodeType === 1 ? n : n.parentNode; var h = p && p.closest && p.closest('[data-h]'); if (h) setHtml(h); else walk(n); });
          else if (m.type === 'characterData') { var h = m.target.parentNode && m.target.parentNode.closest && m.target.parentNode.closest('[data-h]'); if (h) setHtml(h); else walk(m.target); }
          else if (m.type === 'attributes') setAttr(m.target, m.attributeName);
        });
      } finally { obs.observe(document.body, cfg); }
    });
    obs.observe(document.body, cfg);
  }
  var cfg = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS };

  function apply() {
    document.documentElement.lang = lang === 'en' ? 'en' : 'pt-BR';
    var b = document.getElementById('lang');
    if (b) { b.textContent = lang === 'en' ? 'PT' : 'EN'; b.setAttribute('data-notr', ''); }
    if (obs) obs.disconnect();
    walk(document.body);
    if (obs) obs.observe(document.body, cfg);
  }
  function set(l) {
    lang = l === 'en' ? 'en' : 'pt';
    try { localStorage.setItem(KEY, lang); } catch (e) {}
    apply();
    if (typeof window.onLang === 'function') window.onLang(lang);
  }

  window.flexI18n = { get lang() { return lang; }, set: set, tr: tr, apply: apply };
  window.t = tr;
  window.L = function (pt, en) { return lang === 'en' ? en : pt; };
  window.LOC = function () { return lang === 'en' ? 'en-US' : 'pt-BR'; };

  function init() { apply(); start(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
