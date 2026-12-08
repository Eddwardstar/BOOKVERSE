
(() => {
  const cfg = window.BOOKVERSE_CONFIG || {};

  const configured =
    typeof cfg.SUPABASE_URL === "string" &&
    cfg.SUPABASE_URL.startsWith("https://") &&
    typeof cfg.SUPABASE_ANON_KEY === "string" &&
    cfg.SUPABASE_ANON_KEY.length > 20;

  const sb = configured
    ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
    : null;

  const $ = (id) => document.getElementById(id);

  const state = {
    user: null,
    mode: "login",
    books: [],
    selected: null,
    pages: [],
    page: 0,
    readerMode: "scroll"
  };

  const toast = (msg) => {
    $("toast").textContent = msg;
    $("toast").classList.add("show");
    setTimeout(() => $("toast").classList.remove("show"), 2600);
  };

  const esc = (s = "") =>
    String(s).replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));

  const googleUrl = (q) =>
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=24&printType=books${
      cfg.GOOGLE_BOOKS_API_KEY
        ? "&key=" + encodeURIComponent(cfg.GOOGLE_BOOKS_API_KEY)
        : ""
    }`;

  async function searchBooks(q = "subject:fantasy") {
    $("catalogStatus").textContent = "Buscando...";
    $("bookGrid").innerHTML =
      '<div class="empty-state">Procurando histórias...</div>';

    try {
      const res = await fetch(googleUrl(q));

      if (!res.ok) {
        throw new Error("A busca do Google Books não respondeu.");
      }

      const data = await res.json();

      state.books = (data.items || []).map(v => {
        const x = v.volumeInfo || {};

        return {
          id: v.id,
          title: x.title || "Título não informado",
          author: (x.authors || ["Autor não informado"]).join(", "),
          description: x.description || "Sem descrição disponível.",
          cover: (
            x.imageLinks?.thumbnail ||
            x.imageLinks?.smallThumbnail ||
            ""
          ).replace("http://", "https://"),
          maturity: x.maturityRating || "NOT_SPECIFIED",
          info: x.infoLink || "",
          categories: x.categories || []
        };
      });

      $("catalogStatus").textContent =
        `${data.totalItems || 0} resultados encontrados`;

      renderBooks();

    } catch (e) {
      $("catalogStatus").textContent = "Não foi possível carregar";
      $("bookGrid").innerHTML =
        `<div class="empty-state">${esc(e.message)}</div>`;
    }
  }

  function card(book, local = false) {
    const cover = book.cover_url || book.cover || "";

    return `
      <article class="book-card"
        data-book="${esc(book.id)}"
        data-local="${local}">

        <div class="cover-wrap">
          ${
            cover
              ? `<img src="${esc(cover)}"
                  alt="Capa de ${esc(book.title)}"
                  loading="lazy">`
              : `<div class="cover-placeholder">
                  ${esc(book.title)}
                </div>`
          }
        </div>

        <h3>${esc(book.title)}</h3>
        <p>${esc(book.author || "Autor não informado")}</p>
      </article>
    `;
  }

  function renderBooks() {
    $("bookGrid").innerHTML = state.books.length
      ? state.books.map(b => card(b)).join("")
      : '<div class="empty-state">Nenhum livro encontrado. Tente outra pesquisa.</div>';
  }

  async function loadLibrary() {
    if (!sb || !state.user) {
      $("libraryGrid").innerHTML =
        '<div class="empty-state">Entre na sua conta para ver sua biblioteca.</div>';
      return;
    }

    const { data, error } = await sb
      .from("library_books")
      .select("*");

    if (error) {
      $("libraryGrid").innerHTML =
        '<div class="empty-state">Sua biblioteca aparecerá aqui quando houver livros desbloqueados.</div>';
      return;
    }

    $("libraryGrid").innerHTML = data?.length
      ? data.map(b => card({ ...b, cover_url: b.cover_url }, true)).join("")
      : '<div class="empty-state">Sua biblioteca ainda está vazia. Livros autorizados aparecerão aqui.</div>';
  }

  async function updateSession() {
    if (!sb) {
      $("userLabel").textContent = "Configure o Supabase";
      return;
    }

    const { data } = await sb.auth.getSession();

    state.user = data.session?.user || null;

    $("userLabel").textContent =
      state.user?.user_metadata?.display_name ||
      state.user?.email ||
      "Visitante";

    $("loginOpen").classList.toggle("hidden", !!state.user);
    $("signupOpen").classList.toggle("hidden", !!state.user);
    $("logoutBtn").classList.toggle("hidden", !state.user);

    await loadLibrary();
  }

  function openAuth(mode) {
    state.mode = mode;

    $("authTitle").textContent =
      mode === "signup" ? "Crie sua conta" : "Entre no seu universo";

    $("authSubmit").textContent =
      mode === "signup" ? "Criar conta" : "Entrar";

    $("nameField").classList.toggle("hidden", mode !== "signup");

    $("switchAuth").textContent =
      mode === "signup"
        ? "Já tem conta? Entrar"
        : "Ainda não tem conta? Criar conta";

    $("authMessage").textContent = "";
    $("authDialog").showModal();
  }

  async function submitAuth(e) {
    e.preventDefault();

    if (!sb) {
      $("authMessage").textContent =
        "Configure a URL e a chave pública do Supabase em config.js.";
      return;
    }

    const email = $("email").value.trim();
    const password = $("password").value;
    const name = $("displayName").value.trim();

    $("authSubmit").disabled = true;
    $("authMessage").textContent = "Aguarde...";

    let result;

    if (state.mode === "signup") {
      result = await sb.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: name || "Leitor"
          },
          emailRedirectTo: location.origin
        }
      });
    } else {
      result = await sb.auth.signInWithPassword({
        email,
        password
      });
    }

    $("authSubmit").disabled = false;

    if (result.error) {
      $("authMessage").textContent = result.error.message;
      return;
    }

    if (state.mode === "signup" && !result.data.session) {
      $("authMessage").textContent =
        "Cadastro criado. Confira seu e-mail para confirmar a conta.";
      return;
    }

    $("authMessage").textContent = "Conta conectada!";
    $("authDialog").close();

    await updateSession();
    toast("Bem-vindo ao BOOKVERSE.");
  }

  async function forgotPassword() {
    if (!sb) {
      $("authMessage").textContent = "Configure primeiro o Supabase.";
      return;
    }

    const email = $("email").value.trim();

    if (!email) {
      $("authMessage").textContent = "Digite seu e-mail primeiro.";
      return;
    }

    const { error } = await sb.auth.resetPasswordForEmail(email, {
      redirectTo: location.origin
    });

    $("authMessage").textContent = error
      ? error.message
      : "Se o endereço estiver cadastrado, você receberá as instruções de recuperação.";
  }

  async function showBook(id, local = false) {
    let b;

    if (local) {
      const { data } = await sb
        .from("library_books")
        .select("*")
        .eq("id", id)
        .single();

      b = data;
    } else {
      b = state.books.find(x => x.id === id);
    }

    if (!b) return;

    state.selected = b;

    const description =
      b.description || "Descrição não disponível.";

    $("bookDetails").innerHTML = `
      <div class="detail-layout">
        <div>
          ${
            (b.cover_url || b.cover)
              ? `<img src="${esc(b.cover_url || b.cover)}" alt="">`
              : `<div class="cover-wrap cover-placeholder">
                  ${esc(b.title)}
                </div>`
          }
        </div>

        <div>
          <p class="eyebrow">DETALHES DO LIVRO</p>
          <h2>${esc(b.title)}</h2>
          <p>${esc(b.author || "Autor não informado")}</p>
          <p>${esc(description.slice(0, 1100))}</p>

          <p class="muted">
            Classificação etária:
            ${esc(
              b.age_rating ||
              (b.maturity === "MATURE"
                ? "Marcado como adulto pelo Google Books"
                : "Não informada")
            )}
          </p>

          <div class="detail-actions">
            ${
              local
                ? '<button class="btn btn-gold" id="readBook">Ler agora</button>'
                : '<button class="btn btn-gold" id="requestBook">Ver disponibilidade</button>'
            }

            ${
              b.info
                ? `<a class="btn btn-outline"
                    href="${esc(b.info)}"
                    target="_blank"
                    rel="noopener">Ver edição</a>`
                : ""
            }
          </div>

          <p class="fine-print">
            A presença no Google Books não significa que o texto integral esteja liberado para distribuição.
          </p>
        </div>
      </div>
    `;

    $("bookDialog").showModal();

    $("readBook")?.addEventListener("click", () => openReader(b));

    $("requestBook")?.addEventListener("click", () => {
      toast("Este resultado é uma referência bibliográfica. O livro completo só será liberado quando houver arquivo autorizado.");
    });
  }

  async function openReader(book) {
    if (!sb || !state.user) {
      toast("Entre na sua conta para ler.");
      return;
    }

    const { data, error } = await sb
      .from("library_books")
      .select("content_text")
      .eq("id", book.id)
      .single();

    if (error || !data?.content_text) {
      toast("O texto autorizado deste livro ainda não foi adicionado.");
      return;
    }

    $("bookDialog").close();

    $("readerTitle").textContent = book.title;

    state.pages = splitPages(data.content_text);
    state.page = 0;

    setReaderMode("scroll");

    $("readerContent").textContent = data.content_text;
    $("readerDialog").showModal();

    await saveProgress(book.id, 1, 0);
  }

  function splitPages(text) {
    const paras = text.split(/\n\s*\n/);
    const pages = [];
    let page = "";

    for (const p of paras) {
      if ((page + p).length > 1800 && page) {
        pages.push(page.trim());
        page = "";
      }

      page += p + "\n\n";
    }

    if (page) pages.push(page.trim());

    return pages;
  }

  function setReaderMode(mode) {
    state.readerMode = mode;

    const el = $("readerContent");

    el.classList.toggle("page-mode", mode === "pages");

    $("pageControls").classList.toggle("hidden", mode !== "pages");

    $("readerModeLabel").textContent =
      mode === "pages"
        ? "Leitura por páginas"
        : "Rolagem contínua";

    if (mode === "pages") renderPage();
  }

  function renderPage() {
    $("readerContent").textContent =
      state.pages[state.page] || "";

    $("pageCounter").textContent =
      `Página ${state.page + 1} de ${state.pages.length}`;
  }

  async function saveProgress(bookId, page, scroll) {
    if (!sb || !state.user) return;

    await sb.from("reading_progress").upsert({
      user_id: state.user.id,
      book_id: bookId,
      reading_mode: state.readerMode,
      current_page: page,
      scroll_position: scroll,
      updated_at: new Date().toISOString()
    }, {
      onConflict: "user_id,book_id"
    });
  }

  function bind() {
    $("year").textContent = new Date().getFullYear();

    $("searchForm").addEventListener("submit", e => {
      e.preventDefault();

      const q = $("searchInput").value.trim();

      if (q) searchBooks(q);
    });

    $("categoryChips").addEventListener("click", e => {
      const b = e.target.closest("[data-query]");

      if (!b) return;

      document.querySelectorAll(".chip").forEach(x => {
        x.classList.toggle("active", x === b);
      });

      searchBooks(b.dataset.query);
    });

    $("bookGrid").addEventListener("click", e => {
      const c = e.target.closest("[data-book]");

      if (c) showBook(c.dataset.book);
    });

    $("libraryGrid").addEventListener("click", e => {
      const c = e.target.closest("[data-book]");

      if (c) showBook(c.dataset.book, true);
    });

    $("loginOpen").onclick = () => openAuth("login");
    $("signupOpen").onclick = () => openAuth("signup");

    $("switchAuth").onclick = () => {
      openAuth(state.mode === "signup" ? "login" : "signup");
    };

    $("authForm").addEventListener("submit", submitAuth);

    $("forgotPassword").onclick = forgotPassword;

    $("logoutBtn").onclick = async () => {
      await sb?.auth.signOut();
      await updateSession();
      toast("Você saiu da conta.");
    };

    document.querySelectorAll("[data-close]").forEach(b => {
      b.addEventListener("click", () => {
        b.closest("dialog").close();
      });
    });

    $("scrollMode").onclick = () => setReaderMode("scroll");
    $("pageMode").onclick = () => setReaderMode("pages");

    $("prevPage").onclick = () => {
      state.page = Math.max(0, state.page - 1);
      renderPage();
    };

    $("nextPage").onclick = () => {
      state.page = Math.min(state.pages.length - 1, state.page + 1);
      renderPage();
    };

    if (sb) {
      sb.auth.onAuthStateChange(() => updateSession());
    }
  }

  function particles() {
    const c = $("particles");
    const ctx = c.getContext("2d");

    let dots = [];

    function resize() {
      c.width = innerWidth * devicePixelRatio;
      c.height = innerHeight * devicePixelRatio;

      ctx.setTransform(
        devicePixelRatio,
        0,
        0,
        devicePixelRatio,
        0,
        0
      );

      dots = Array.from({ length: 65 }, () => ({
        x: Math.random() * innerWidth,
        y: Math.random() * innerHeight,
        r: Math.random() * 1.5 + 0.3,
        v: Math.random() * 0.22 + 0.04
      }));
    }

    function draw() {
      ctx.clearRect(0, 0, innerWidth, innerHeight);

      ctx.fillStyle = "#e5c77e";

      dots.forEach(d => {
        d.y -= d.v;

        if (d.y < 0) d.y = innerHeight;

        ctx.globalAlpha = 0.25;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      });

      requestAnimationFrame(draw);
    }

    addEventListener("resize", resize);

    resize();
    draw();
  }

  bind();
  particles();
  updateSession();
  searchBooks();

})();
