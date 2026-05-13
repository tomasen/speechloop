// Underlined letters mark the syllable that carries primary stress —
// i.e. where the reader should raise volume / pitch when speaking aloud.
const PROMPTS = [
  { text: "It was the b<u>e</u>st of t<u>i</u>mes, it was the w<u>o</u>rst of t<u>i</u>mes.", cite: "Dickens, A Tale of Two Cities" },
  { text: "It is a tr<u>u</u>th univ<u>e</u>rsally ackn<u>ow</u>ledged, that a s<u>i</u>ngle m<u>a</u>n in poss<u>e</u>ssion of a g<u>oo</u>d f<u>o</u>rtune, must be in w<u>a</u>nt of a w<u>i</u>fe.", cite: "Austen, Pride and Prejudice" },
  { text: "<u>A</u>ll h<u>a</u>ppy f<u>a</u>milies are al<u>i</u>ke; <u>ea</u>ch unh<u>a</u>ppy f<u>a</u>mily is unh<u>a</u>ppy in its <u>o</u>wn w<u>a</u>y.", cite: "Tolstoy, Anna Karenina" },
  { text: "To b<u>e</u>, or n<u>o</u>t to b<u>e</u>: that <u>i</u>s the qu<u>e</u>stion.", cite: "Shakespeare, Hamlet" },
  { text: "Tw<u>o</u> r<u>oa</u>ds div<u>e</u>rged in a w<u>oo</u>d, and <u>I</u> t<u>oo</u>k the <u>o</u>ne l<u>e</u>ss tr<u>a</u>veled b<u>y</u>, and that has m<u>a</u>de <u>a</u>ll the d<u>i</u>fference.", cite: "Frost, The Road Not Taken" },
  { text: "Do n<u>o</u>t go g<u>e</u>ntle into that g<u>oo</u>d n<u>i</u>ght. R<u>a</u>ge, r<u>a</u>ge ag<u>ai</u>nst the d<u>y</u>ing of the l<u>i</u>ght.", cite: "Dylan Thomas" },
  { text: "H<u>o</u>pe is the th<u>i</u>ng with f<u>ea</u>thers that p<u>e</u>rches in the s<u>ou</u>l, and s<u>i</u>ngs the t<u>u</u>ne with<u>ou</u>t the w<u>o</u>rds, and n<u>e</u>ver st<u>o</u>ps at <u>a</u>ll.", cite: "Emily Dickinson" },
  { text: "<u>I</u> have a dr<u>ea</u>m that <u>o</u>ne d<u>a</u>y this n<u>a</u>tion will r<u>i</u>se <u>u</u>p and l<u>i</u>ve <u>ou</u>t the tr<u>u</u>e m<u>ea</u>ning of its cr<u>ee</u>d.", cite: "Martin Luther King Jr." },
  { text: "<u>A</u>sk n<u>o</u>t what your c<u>ou</u>ntry can d<u>o</u> for y<u>ou</u> — <u>a</u>sk what y<u>ou</u> can d<u>o</u> for your c<u>ou</u>ntry.", cite: "John F. Kennedy" },
  { text: "We are s<u>u</u>ch st<u>u</u>ff as dr<u>ea</u>ms are m<u>a</u>de on, and our l<u>i</u>ttle l<u>i</u>fe is r<u>ou</u>nded with a sl<u>ee</u>p.", cite: "Shakespeare, The Tempest" },
  { text: "<u>A</u>ll the w<u>o</u>rld's a st<u>a</u>ge, and <u>a</u>ll the m<u>e</u>n and w<u>o</u>men m<u>e</u>rely pl<u>a</u>yers.", cite: "Shakespeare, As You Like It" },
  { text: "L<u>a</u>st n<u>i</u>ght <u>I</u> dr<u>ea</u>mt I w<u>e</u>nt to M<u>a</u>nderley ag<u>ai</u>n.", cite: "du Maurier, Rebecca" },
  { text: "<u>O</u>nce upon a m<u>i</u>dnight dr<u>ea</u>ry, while <u>I</u> p<u>o</u>ndered, w<u>ea</u>k and w<u>ea</u>ry, <u>o</u>ver m<u>a</u>ny a qu<u>ai</u>nt and c<u>u</u>rious v<u>o</u>lume of forg<u>o</u>tten l<u>o</u>re.", cite: "Poe, The Raven" },
  { text: "The w<u>oo</u>ds are l<u>o</u>vely, d<u>a</u>rk and d<u>ee</u>p, but <u>I</u> have pr<u>o</u>mises to k<u>ee</u>p, and m<u>i</u>les to g<u>o</u> bef<u>o</u>re I sl<u>ee</u>p.", cite: "Frost, Stopping by Woods on a Snowy Evening" },
  { text: "Shall <u>I</u> comp<u>a</u>re thee to a s<u>u</u>mmer's d<u>a</u>y? Thou <u>a</u>rt m<u>o</u>re l<u>o</u>vely and m<u>o</u>re t<u>e</u>mperate.", cite: "Shakespeare, Sonnet 18" },
  { text: "<u>I</u> am the m<u>a</u>ster of my f<u>a</u>te, <u>I</u> am the c<u>a</u>ptain of my s<u>ou</u>l.", cite: "Henley, Invictus" },
  { text: "We ch<u>oo</u>se to g<u>o</u> to the m<u>oo</u>n in this d<u>e</u>cade and d<u>o</u> the <u>o</u>ther th<u>i</u>ngs, n<u>o</u>t because they are <u>ea</u>sy, but because they are h<u>a</u>rd.", cite: "John F. Kennedy" },
  { text: "Fr<u>ie</u>nds, R<u>o</u>mans, c<u>ou</u>ntrymen, l<u>e</u>nd me your <u>ea</u>rs; <u>I</u> come to b<u>u</u>ry C<u>ae</u>sar, n<u>o</u>t to pr<u>a</u>ise him.", cite: "Shakespeare, Julius Caesar" },
  { text: "The f<u>o</u>g c<u>o</u>mes on l<u>i</u>ttle c<u>a</u>t f<u>ee</u>t. It s<u>i</u>ts l<u>oo</u>king <u>o</u>ver h<u>a</u>rbor and c<u>i</u>ty on s<u>i</u>lent h<u>au</u>nches and then m<u>o</u>ves on.", cite: "Sandburg, Fog" },
  { text: "Tom<u>o</u>rrow, and tom<u>o</u>rrow, and tom<u>o</u>rrow, cr<u>ee</u>ps in this p<u>e</u>tty p<u>a</u>ce from d<u>a</u>y to d<u>a</u>y.", cite: "Shakespeare, Macbeth" },
  { text: "Wh<u>e</u>ther <u>I</u> shall t<u>u</u>rn <u>ou</u>t to b<u>e</u> the h<u>e</u>ro of my <u>o</u>wn l<u>i</u>fe, or wh<u>e</u>ther that st<u>a</u>tion will be h<u>e</u>ld by <u>a</u>nybody <u>e</u>lse, these p<u>a</u>ges must sh<u>o</u>w.", cite: "Dickens, David Copperfield" },

  // --- Everyday conversation ---
  { text: "H<u>e</u>y, s<u>o</u>rry I'm l<u>a</u>te — tr<u>a</u>ffic was a n<u>i</u>ghtmare this m<u>o</u>rning.", cite: "Everyday conversation" },
  { text: "Could you d<u>o</u> me a f<u>a</u>vor and p<u>a</u>ss the s<u>a</u>lt?", cite: "Everyday conversation" },
  { text: "I'll have a l<u>a</u>rge c<u>o</u>ffee with cr<u>ea</u>m and tw<u>o</u> s<u>u</u>gars, pl<u>ea</u>se.", cite: "Everyday conversation" },
  { text: "So h<u>ow</u> was your w<u>ee</u>kend? Did you d<u>o</u> <u>a</u>nything f<u>u</u>n?", cite: "Everyday conversation" },
  { text: "H<u>o</u>nestly, I d<u>o</u>n't th<u>i</u>nk we have t<u>i</u>me to f<u>i</u>nish this tod<u>a</u>y.", cite: "Everyday conversation" },
  { text: "Exc<u>u</u>se me, do you kn<u>o</u>w where the n<u>ea</u>rest ph<u>a</u>rmacy is?", cite: "Everyday conversation" },
  { text: "Th<u>a</u>nks so m<u>u</u>ch for your h<u>e</u>lp — I r<u>ea</u>lly appr<u>e</u>ciate it.", cite: "Everyday conversation" },
  { text: "W<u>ai</u>t, are you s<u>e</u>rious? That c<u>a</u>n't p<u>o</u>ssibly be tr<u>u</u>e.", cite: "Everyday conversation" },
  { text: "I'm just g<u>oi</u>ng to gr<u>a</u>b a qu<u>i</u>ck b<u>i</u>te and then h<u>ea</u>d b<u>a</u>ck.", cite: "Everyday conversation" },
  { text: "H<u>o</u>ld on a s<u>e</u>cond, I th<u>i</u>nk you m<u>i</u>ght be on to s<u>o</u>mething.", cite: "Everyday conversation" },
  { text: "Can we m<u>o</u>ve the m<u>ee</u>ting to Th<u>u</u>rsday afterno<u>o</u>n inst<u>ea</u>d?", cite: "Everyday conversation" },
  { text: "H<u>o</u>nestly, I have n<u>o</u> id<u>ea</u> what I'm d<u>oi</u>ng h<u>a</u>lf the t<u>i</u>me.", cite: "Everyday conversation" },
  { text: "Would you m<u>i</u>nd k<u>ee</u>ping it d<u>ow</u>n? I'm tr<u>y</u>ing to c<u>o</u>ncentrate.", cite: "Everyday conversation" },
  { text: "That's <u>a</u>ctually a r<u>ea</u>lly g<u>oo</u>d p<u>oi</u>nt — I h<u>a</u>dn't th<u>ou</u>ght of it that w<u>a</u>y.", cite: "Everyday conversation" },
  { text: "Let me g<u>e</u>t b<u>a</u>ck to you on that — I n<u>ee</u>d to ch<u>e</u>ck with my b<u>o</u>ss f<u>i</u>rst.", cite: "Everyday conversation" },
  { text: "<u>O</u>h, you've g<u>o</u>t to be k<u>i</u>dding me. N<u>o</u>t ag<u>ai</u>n.", cite: "Everyday conversation" },
  { text: "Wh<u>a</u>t t<u>i</u>me should we m<u>ee</u>t up tom<u>o</u>rrow? S<u>a</u>me pl<u>a</u>ce as <u>u</u>sual?", cite: "Everyday conversation" },
  { text: "I've been m<u>ea</u>ning to c<u>a</u>ll you all w<u>ee</u>k — s<u>o</u>rry I d<u>i</u>dn't get b<u>a</u>ck s<u>oo</u>ner.", cite: "Everyday conversation" },
  { text: "Just g<u>i</u>ve me a h<u>ea</u>ds <u>u</u>p if <u>a</u>nything ch<u>a</u>nges, ok<u>a</u>y?", cite: "Everyday conversation" },
  { text: "I'm n<u>o</u>t s<u>u</u>re I f<u>o</u>llow — could you w<u>a</u>lk me through that <u>o</u>ne m<u>o</u>re t<u>i</u>me?", cite: "Everyday conversation" },
];

function stripStress(s) {
  return s.replace(/<\/?u>/g, "");
}

(function setupPrompt() {
  const textEl = document.getElementById("promptText");
  const citeEl = document.getElementById("promptCite");
  const promptEl = document.getElementById("prompt");
  let lastIdx = -1;
  let currentRaw = null;

  function showRandom() {
    let idx;
    do {
      idx = Math.floor(Math.random() * PROMPTS.length);
    } while (idx === lastIdx && PROMPTS.length > 1);
    lastIdx = idx;
    const p = PROMPTS[idx];
    currentRaw = p.text;
    if (textEl) textEl.innerHTML = "“" + p.text + "”";
    if (citeEl) citeEl.textContent = "— " + p.cite;
  }

  async function speak() {
    if (!currentRaw) return;
    const plain = stripStress(currentRaw);
    const url = "/tts?text=" + encodeURIComponent(plain);
    try {
      const audio = new Audio(url);
      await new Promise((resolve, reject) => {
        audio.onended = resolve;
        audio.onerror = () => reject(new Error("audio load failed"));
        const p = audio.play();
        if (p && p.catch) p.catch(reject);
      });
      return;
    } catch (_) {
      // fall through to Web Speech
    }
    if (!("speechSynthesis" in window)) return;
    await new Promise((resolve) => {
      speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(plain);
      utter.lang = "en-US";
      utter.rate = 0.95;
      utter.onend = resolve;
      utter.onerror = resolve;
      speechSynthesis.speak(utter);
    });
  }

  showRandom();
  if (promptEl) promptEl.addEventListener("click", showRandom);

  window.SpeechLoopPrompt = { speak };
})();
