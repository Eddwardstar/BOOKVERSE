
(() => {
  "use strict";

  const cfg = window.BOOKVERSE_CONFIG || {};

  const configured =
    typeof cfg.SUPABASE_URL === "string" &&
    cfg.SUPABASE_URL.startsWith("https://") &&
    typeof cfg.SUPABASE_ANON_KEY === "string" &&
    cfg.SUPABASE_ANON_KEY.length > 20;

  const sb = configured && window.supabase
    ? window.supabase.createClient(
        cfg.SUPABASE_URL,
        cfg.SUPABASE_ANON_KEY
      )
    : null;

  const $ = id => document.getElementById(id);

  const state = {
    user: null,
    mode: "login",
    books: [],
    selected: null,
    pages: [],
    page: 0,
    readerMode: "scroll",
    toastTimer: null
  };

  const toast = msg => {
    const el = $("toast");
    if (!el) return;

    el.textContent = msg;
    el.classList.add("show");

    clearTimeout(state.toastTimer);

    state.toastTimer = setTimeout(() => {
      el.classList.remove("show");
    }, 2800);
  };

  const esc = (s = "") =>
    String(s).replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));

  const googleUrl = q =>
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=24&printType=books${
      cfg.GOOGLE_BOOKS_API_KEY
        ? "&key=" + encodeURIComponent(cfg.GOOGLE_BOOKS_API_KEY)
        : ""
    }`;

  function normalizeBook(v) {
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
  }

  async function searchBooks(q = "subject:fantasy") {
    const catalogStatus = $("catalogStatus");
    const bookGrid = $("bookGrid");

    if (catalogStatus) {
      catalogStatus.textContent = "Buscando no catálogo...";
    }

    if (bookGrid) {
      bookGrid.innerHTML =
        '<div class="empty-state">Procurando histórias...</div>';
    }

    try {
      const res = await fetch(googleUrl(q));

      if (!res.ok) {
        throw new Error("O catálogo não respondeu. Tente novamente.");
      }

      const data = await res.json();

      state.books = (data.items || []).map(normalizeBook);

      if (catalogStatus) {
        catalogStatus.textContent =
          `${data.totalItems || 0} resultados encontrados`;
      }

      renderBooks();
      renderFeatured();

    } catch (e) {
      if (catalogStatus) {
        catalogStatus.textContent = "Catálogo indisponível";
      }

      if (bookGrid) {
        bookGrid.innerHTML =
          `<div class="empty-state">${esc(e.message)}</div>`;
      }

      const featuredGrid = $("featuredGrid");

      if (featuredGrid) {
        featuredGrid.innerHTML =
          '<div class="empty-state">Não foi possível carregar os destaques agora.</div>';
      }
    }
  }

  function card(book, local = false) {
    const cover = book.cover_url || book.cover || "";
    const id = book.id;

    return `
      <article class="book-card"
        data-book="${esc(id)}"
        data-local="${local ? "true" : "false"}"
        tabindex="0"
        role="button"
        aria-label="Ver detalhes de ${esc(book.title)}">

        <div class="cover-wrap">
          ${
            cover
              ? `<img
                  src="${esc(cover)}"
                  alt="Capa de ${esc(book.title)}"
                  loading="lazy"
                  onerror="this.parentElement.innerHTML='<div class=&quot;cover-placeholder&quot;>${esc(book.title)}</div>'">`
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
    const grid = $("bookGrid");
    if (!grid) return;

    grid.innerHTML = state.books.length
      ? state.books.map(book => card(book)).join("")
      : '<div class="empty-state">Nenhum livro encontrado. Tente outra pesquisa.</div>';
  }

  function renderFeatured() {
    const grid = $("featuredGrid");
    if (!grid) return;

    const books = state.books.slice(0, 6);

    grid.innerHTML = books.length
      ? books.map(book => card(book)).join("")
      : '<div class="empty-state">Nenhum destaque disponível neste momento.</div>';
  }

  async function loadLibrary() {
    const libraryGrid = $("libraryGrid");
    if (!libraryGrid) return;

    if (!sb || !state.user) {
      libraryGrid.innerHTML =
        '<div class="empty-state">Entre na sua conta para ver sua biblioteca.</div>';
      return;
    }

    const { data, error } = await sb
      .from("library_books")
      .select("*");

    if (error) {
      console.error("Erro ao carregar biblioteca:", error);

      libraryGrid.innerHTML =
        '<div class="empty-state">Não foi possível carregar sua biblioteca agora.</div>';

      return;
    }

    libraryGrid.innerHTML = data?.length
      ? data.map(book => card({
          ...book,
          cover_url: book.cover_url
        }, true)).join("")
      : '<div class="empty-state">Sua biblioteca ainda está vazia. Livros autorizados aparecerão aqui.</div>';
  }

  async function updateSession() {
    if (!sb) {
      const label = $("userLabel");
      if (label) label.textContent = "Configure o Supabase";
      return;
    }

    const { data, error } = await sb.auth.getSession();

    if (error) {
      console.error("Erro ao verificar sessão:", error);
      return;
    }

    state.user = data.session?.user || null;

    const userLabel = $("userLabel");
    if (userLabel) {
      userLabel.textContent =
        state.user?.user_metadata?.display_name ||
        state.user?.email ||
        "Visitante";
    }

    $("loginOpen")?.classList.toggle("hidden", !!state.user);
    $("signupOpen")?.classList.toggle("hidden", !!state.user);
    $("logoutBtn")?.classList.toggle("hidden", !state.user);

    await loadLibrary();
  }

  function openAuth(mode) {
    state.mode = mode;

    const authTitle = $("authTitle");
    const authSubmit = $("authSubmit");
    const nameField = $("nameField");
    const password = $("password");
    const switchAuth = $("switchAuth");
    const authMessage = $("authMessage");
    const authDialog = $("authDialog");

    if (authTitle) {
      authTitle.textContent =
        mode === "signup"
          ? "Crie sua conta"
          : "Entre no seu universo";
    }

    if (authSubmit) {
      authSubmit.textContent =
        mode === "signup"
          ? "Criar conta"
          : "Entrar";
    }

    nameField?.classList.toggle("hidden", mode !== "signup");

    if (password) {
      password.autocomplete =
        mode === "signup"
          ? "new-password"
          : "current-password";
    }

    if (switchAuth) {
      switchAuth.textContent =
        mode === "signup"
          ? "Já tem conta? Entrar"
          : "Ainda não tem conta? Criar conta";
    }

    if (authMessage) authMessage.textContent = "";

    if (authDialog) authDialog.showModal();
  }

  async function submitAuth(e) {
    e.preventDefault();

    const authMessage = $("authMessage");
    const authSubmit = $("authSubmit");

    if (!sb) {
      if (authMessage) {
        authMessage.textContent =
          "Configure a URL e a chave pública do Supabase em config.js.";
      }
      return;
    }

    const email = $("email")?.value.trim() || "";
    const password = $("password")?.value || "";
    const name = $("displayName")?.value.trim() || "";

    if (authSubmit) authSubmit.disabled = true;
    if (authMessage) authMessage.textContent = "Aguarde...";

    try {
      let result;

      if (state.mode === "signup") {
        result = await sb.auth.signUp({
          email,
          password,
          options: {
            data: {
              display_name: name || "Leitor"
            },
            emailRedirectTo: location.origin + location.pathname
          }
        });
      } else {
        result = await sb.auth.signInWithPassword({
          email,
          password
        });
      }

      if (result.error) {
        if (authMessage) {
          authMessage.textContent = result.error.message;
        }
        return;
      }

      if (state.mode === "signup" && !result.data.session) {
        if (authMessage) {
          authMessage.textContent =
            "Cadastro criado! Confira sua caixa de entrada e também a pasta de spam para confirmar seu e-mail.";
        }
        return;
      }

      if (authMessage) authMessage.textContent = "Conta conectada!";

      $("authDialog")?.close();

      await updateSession();
      toast("Bem-vindo ao BOOKVERSE.");

    } catch (error) {
      if (authMessage) {
        authMessage.textContent =
          "Não foi possível concluir. Verifique sua conexão e tente novamente.";
      }

      console.error(error);

    } finally {
      if (authSubmit) authSubmit.disabled = false;
    }
  }

  async function forgotPassword() {
    const authMessage = $("authMessage");

    if (!sb) {
      if (authMessage) {
        authMessage.textContent =
          "Configure primeiro o Supabase.";
      }
      return;
    }

    const email = $("email")?.value.trim() || "";

    if (!email) {
      if (authMessage) {
        authMessage.textContent =
          "Digite seu e-mail primeiro.";
      }
      return;
    }

    if (authMessage) {
      authMessage.textContent = "Enviando instruções...";
    }

    try {
      const { error } = await sb.auth.resetPasswordForEmail(email, {
        redirectTo: location.origin + location.pathname
      });

      if (authMessage) {
        authMessage.textContent = error
          ? error.message
          : "Se o endereço estiver cadastrado, você receberá as instruções. Verifique também o spam.";
      }

    } catch (error) {
      if (authMessage) {
        authMessage.textContent =
          "Não foi possível enviar a solicitação. Tente novamente.";
      }

      console.error(error);
    }
  }

  async function showBook(id, local = false) {
    let book;

    if (local) {
      if (!sb) return;

      const { data, error } = await sb
        .from("library_books")
        .select("*")
        .eq("id", id)
        .single();

      if (error) {
        toast("Não foi possível abrir os detalhes deste livro.");
        console.error(error);
        return;
      }

      book = data;

    } else {
      book = state.books.find(item => item.id === id);
    }

    if (!book) return;

    state.selected = book;

    const description =
      book.description || "Descrição não disponível.";

    const cover = book.cover_url || book.cover || "";
    const details = $("bookDetails");

    if (!details) return;

    details.innerHTML = `
      <div class="detail-layout">
        <div>
          ${
            cover
              ? `<img src="${esc(cover)}" alt="Capa de ${esc(book.title)}">`
              : `<div class="cover-wrap cover-placeholder">
                  ${esc(book.title)}
                </div>`
          }
        </div>

        <div>
          <p class="eyebrow">DETALHES DO LIVRO</p>
          <h2>${esc(book.title)}</h2>
          <p>${esc(book.author || "Autor não informado")}</p>
          <p>${esc(description.slice(0, 1100))}</p>

          <p class="muted">
            Classificação etária:
            ${esc(
              book.age_rating ||
              (book.maturity === "MATURE"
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
              book.info
                ? `<a class="btn btn-outline"
                    href="${esc(book.info)}"
                    target="_blank"
                    rel="noopener noreferrer">Ver edição</a>`
                : ""
            }
          </div>

          <p class="fine-print">
            A presença no Google Books não significa que o texto integral esteja liberado para distribuição.
          </p>
        </div>
      </div>
    `;

    $("bookDialog")?.showModal();

    $("readBook")?.addEventListener("click", () => {
      openReader(book);
    });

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

    $("bookDialog")?.close();

    const readerTitle = $("readerTitle");
    const readerContent = $("readerContent");

    if (readerTitle) readerTitle.textContent = book.title;

    state.pages = splitPages(data.content_text);
    state.page = 0;

    setReaderMode("scroll");

    if (readerContent) {
      readerContent.textContent = data.content_text;
      readerContent.scrollTop = 0;
    }

    $("readerDialog")?.showModal();

    await saveProgress(book.id, 1, 0);
  }

  function splitPages(text) {
    const paragraphs = text.split(/\n\s*\n/);
    const pages = [];
    let page = "";

    for (const paragraph of paragraphs) {
      if ((page + paragraph).length > 1800 && page) {
        pages.push(page.trim());
        page = "";
      }

      page += paragraph + "\n\n";
    }

    if (page) {
      pages.push(page.trim());
    }

    return pages;
  }

  function setReaderMode(mode) {
    state.readerMode = mode;

    const el = $("readerContent");
    if (!el) return;

    el.classList.toggle("page-mode", mode === "pages");

    $("pageControls")?.classList.toggle(
      "hidden",
      mode !== "pages"
    );

    const label = $("readerModeLabel");

    if (label) {
      label.textContent =
        mode === "pages"
          ? "Leitura por páginas"
          : "Rolagem contínua";
    }

    if (mode === "pages") {
      renderPage();
    } else if (state.selected) {
      el.textContent = state.pages.join("\n\n");
    }
  }

  function renderPage() {
    const content = $("readerContent");
    const counter = $("pageCounter");

    if (content) {
      content.textContent =
        state.pages[state.page] || "";
    }

    if (counter) {
      counter.textContent =
        `Página ${state.page + 1} de ${state.pages.length}`;
    }
  }

  async function saveProgress(bookId, page, scroll) {
    if (!sb || !state.user) return;

    const { error } = await sb
      .from("reading_progress")
      .upsert({
        user_id: state.user.id,
        book_id: bookId,
        reading_mode: state.readerMode,
        current_page: page,
        scroll_position: scroll,
        updated_at: new Date().toISOString()
      }, {
        onConflict: "user_id,book_id"
      });

    if (error) {
      console.error("Não foi possível salvar o progresso:", error);
    }
  }

  function openCardFromEvent(e, container) {
    const target = e.target.closest("[data-book]");

    if (!target || !container.contains(target)) return;

    showBook(
      target.dataset.book,
      target.dataset.local === "true"
    );
  }

  function bindCardGrid(id) {
    const container = $(id);
    if (!container) return;

    container.addEventListener("click", e => {
      openCardFromEvent(e, container);
    });

    container.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openCardFromEvent(e, container);
      }
    });
  }

  function bind() {
    const year = $("year");
    if (year) {
      year.textContent = new Date().getFullYear();
    }

    $("searchForm")?.addEventListener("submit", e => {
      e.preventDefault();

      const query = $("searchInput")?.value.trim();

      if (query) {
        document.querySelectorAll(".chip").forEach(chip => {
          chip.classList.remove("active");
        });

        searchBooks(query);
      }
    });

    $("categoryChips")?.addEventListener("click", e => {
      const button = e.target.closest("[data-query]");

      if (!button) return;

      document.querySelectorAll(".chip").forEach(chip => {
        chip.classList.toggle("active", chip === button);
      });

      const searchInput = $("searchInput");
      if (searchInput) searchInput.value = "";

      searchBooks(button.dataset.query);
    });

    bindCardGrid("bookGrid");
    bindCardGrid("featuredGrid");
    bindCardGrid("libraryGrid");

    $("loginOpen")?.addEventListener("click", () => {
      openAuth("login");
    });

    $("signupOpen")?.addEventListener("click", () => {
      openAuth("signup");
    });

    $("switchAuth")?.addEventListener("click", () => {
      openAuth(
        state.mode === "signup"
          ? "login"
          : "signup"
      );
    });

    $("authForm")?.addEventListener("submit", submitAuth);

    $("forgotPassword")?.addEventListener("click", forgotPassword);

    $("logoutBtn")?.addEventListener("click", async () => {
      if (!sb) return;

      const { error } = await sb.auth.signOut();

      if (error) {
        toast("Não foi possível sair da conta.");
        return;
      }

      await updateSession();
      toast("Você saiu da conta.");
    });

    document.querySelectorAll("[data-close]").forEach(button => {
      button.addEventListener("click", () => {
        button.closest("dialog")?.close();
      });
    });

    $("scrollMode")?.addEventListener("click", () => {
      setReaderMode("scroll");
    });

    $("pageMode")?.addEventListener("click", () => {
      setReaderMode("pages");
    });

    $("prevPage")?.addEventListener("click", () => {
      state.page = Math.max(0, state.page - 1);
      renderPage();
    });

    $("nextPage")?.addEventListener("click", () => {
      state.page = Math.min(
        state.pages.length - 1,
        state.page + 1
      );

      renderPage();
    });

    if (sb) {
      sb.auth.onAuthStateChange(() => {
        updateSession();
      });
    }
  }

  function particles() {
    const canvas = $("particles");

    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let dots = [];
    let animationFrame;

    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = window.innerWidth * ratio;
      canvas.height = window.innerHeight * ratio;

      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

      dots = Array.from({ length: 65 }, () => ({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: Math.random() * 1.5 + .3,
        v: Math.random() * .22 + .04
      }));
    }

    function draw() {
      ctx.clearRect(
        0,
        0,
        window.innerWidth,
        window.innerHeight
      );

      ctx.fillStyle = "#e5c77e";

      dots.forEach(dot => {
        dot.y -= dot.v;

        if (dot.y < 0) {
          dot.y = window.innerHeight;
        }

        ctx.globalAlpha = .25;
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.globalAlpha = 1;

      animationFrame = requestAnimationFrame(draw);
    }

    window.addEventListener("resize", resize);

    resize();
    draw();

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        cancelAnimationFrame(animationFrame);
      } else {
        cancelAnimationFrame(animationFrame);
        draw();
      }
    });
  }

  bind();
  particles();
  updateSession();
  searchBooks("subject:fantasy");

})();
