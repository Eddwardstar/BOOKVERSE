
(() => {
  "use strict";

  const cfg = window.BOOKVERSE_CONFIG || {};
  const $ = (id) => document.getElementById(id);

  const configured =
    typeof cfg.SUPABASE_URL === "string" &&
    cfg.SUPABASE_URL.startsWith("https://") &&
    typeof cfg.SUPABASE_ANON_KEY === "string" &&
    cfg.SUPABASE_ANON_KEY.length > 20;

  const sb =
    configured &&
    window.supabase &&
    typeof window.supabase.createClient === "function"
      ? window.supabase.createClient(
          cfg.SUPABASE_URL,
          cfg.SUPABASE_ANON_KEY
        )
      : null;

  const state = {
    user: null,
    mode: "login",
    books: [],
    selected: null,
    pages: [],
    page: 0,
    readerMode: "scroll"
  };

  const esc = (value = "") =>
    String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  function toast(message) {
    const element = $("toast");
    if (!element) return;

    element.textContent = message;
    element.classList.add("show");

    setTimeout(() => {
      element.classList.remove("show");
    }, 2800);
  }

  function authMessage(message) {
    if ($("authMessage")) {
      $("authMessage").textContent = message;
    }
  }

  function redirectUrl() {
    return window.location.href.split("?")[0].split("#")[0];
  }

  function googleUrl(query) {
    const key = cfg.GOOGLE_BOOKS_API_KEY
      ? "&key=" + encodeURIComponent(cfg.GOOGLE_BOOKS_API_KEY)
      : "";

    return (
      "https://www.googleapis.com/books/v1/volumes?q=" +
      encodeURIComponent(query) +
      "&maxResults=24&printType=books" +
      key
    );
  }

  async function searchBooks(query = "subject:fantasy") {
    const status = $("catalogStatus");
    const grid = $("bookGrid");

    if (!status || !grid) return;

    status.textContent = "Buscando...";
    grid.innerHTML =
      '<div class="empty-state">Procurando histórias...</div>';

    try {
      const response = await fetch(googleUrl(query));

      if (!response.ok) {
        throw new Error("Não foi possível pesquisar os livros.");
      }

      const data = await response.json();

      state.books = (data.items || []).map((volume) => {
        const info = volume.volumeInfo || {};

        return {
          id: volume.id,
          title: info.title || "Título não informado",
          author: (info.authors || ["Autor não informado"]).join(", "),
          description: info.description || "Sem descrição disponível.",
          cover: (
            info.imageLinks?.thumbnail ||
            info.imageLinks?.smallThumbnail ||
            ""
          ).replace("http://", "https://"),
          maturity: info.maturityRating || "NOT_SPECIFIED",
          info: info.infoLink || "",
          categories: info.categories || []
        };
      });

      status.textContent =
        (data.totalItems || 0) + " resultados encontrados";

      renderBooks();
    } catch (error) {
      console.error("Erro na pesquisa:", error);

      status.textContent = "Não foi possível carregar";

      grid.innerHTML =
        '<div class="empty-state">' +
        esc(error.message) +
        "</div>";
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
    const grid = $("bookGrid");
    if (!grid) return;

    grid.innerHTML = state.books.length
      ? state.books.map((book) => card(book)).join("")
      : '<div class="empty-state">Nenhum livro encontrado.</div>';
  }

  async function loadLibrary() {
    const grid = $("libraryGrid");
    if (!grid) return;

    if (!sb || !state.user) {
      grid.innerHTML =
        '<div class="empty-state">Entre na sua conta para ver sua biblioteca.</div>';
      return;
    }

    try {
      const { data, error } = await sb
        .from("library_books")
        .select("*");

      if (error) throw error;

      grid.innerHTML = data?.length
        ? data.map((book) => card(book, true)).join("")
        : '<div class="empty-state">Sua biblioteca ainda está vazia.</div>';

    } catch (error) {
      console.error("Erro na biblioteca:", error);

      grid.innerHTML =
        '<div class="empty-state">Não foi possível carregar sua biblioteca.</div>';
    }
  }

  async function updateSession() {
    if (!sb) {
      if ($("userLabel")) {
        $("userLabel").textContent = configured
          ? "Supabase indisponível"
          : "Configure o Supabase";
      }
      return;
    }

    try {
      const { data, error } = await sb.auth.getSession();

      if (error) throw error;

      state.user = data.session?.user || null;

      if ($("userLabel")) {
        $("userLabel").textContent =
          state.user?.user_metadata?.display_name ||
          state.user?.email ||
          "Visitante";
      }

      $("loginOpen")?.classList.toggle("hidden", !!state.user);
      $("signupOpen")?.classList.toggle("hidden", !!state.user);
      $("logoutBtn")?.classList.toggle("hidden", !state.user);

      await loadLibrary();

    } catch (error) {
      console.error("Erro na sessão:", error);
      toast("Não foi possível verificar sua conta.");
    }
  }

  function openAuth(mode) {
    const dialog = $("authDialog");

    if (!dialog) {
      console.error("Elemento authDialog não encontrado.");
      return;
    }

    state.mode = mode;

    if ($("authTitle")) {
      $("authTitle").textContent =
        mode === "signup"
          ? "Crie sua conta"
          : "Entre no seu universo";
    }

    if ($("authSubmit")) {
      $("authSubmit").textContent =
        mode === "signup"
          ? "Criar conta"
          : "Entrar";
    }

    $("nameField")?.classList.toggle(
      "hidden",
      mode !== "signup"
    );

    if ($("switchAuth")) {
      $("switchAuth").textContent =
        mode === "signup"
          ? "Já tem conta? Entrar"
          : "Ainda não tem conta? Criar conta";
    }

    authMessage("");

    if (!dialog.open) {
      dialog.showModal();
    }
  }

  async function submitAuth(event) {
    event.preventDefault();

    if (!sb) {
      authMessage(
        "Supabase indisponível. Confira o config.js e a conexão."
      );
      return;
    }

    const email = $("email")?.value.trim() || "";
    const password = $("password")?.value || "";
    const name = $("displayName")?.value.trim() || "";
    const button = $("authSubmit");

    if (!email || !password) {
      authMessage("Preencha o e-mail e a senha.");
      return;
    }

    if (state.mode === "signup" && password.length < 8) {
      authMessage("A senha precisa ter pelo menos 8 caracteres.");
      return;
    }

    if (button) button.disabled = true;

    authMessage("Conectando sua conta...");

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
            emailRedirectTo: redirectUrl()
          }
        });
      } else {
        result = await sb.auth.signInWithPassword({
          email,
          password
        });
      }

      if (result.error) throw result.error;

      if (state.mode === "signup" && !result.data.session) {
        authMessage(
          "Cadastro criado! Confira seu e-mail para confirmar a conta."
        );
        return;
      }

      $("authDialog")?.close();

      await updateSession();

      toast("Bem-vindo ao BOOKVERSE.");

    } catch (error) {
      console.error("Erro de autenticação:", error);

      authMessage(
        error.message || "Não foi possível concluir o cadastro."
      );

    } finally {
      if (button) button.disabled = false;
    }
  }

  async function forgotPassword() {
    if (!sb) {
      authMessage("Supabase indisponível.");
      return;
    }

    const email = $("email")?.value.trim() || "";

    if (!email) {
      authMessage("Digite seu e-mail primeiro.");
      return;
    }

    authMessage("Enviando instruções...");

    try {
      const { error } = await sb.auth.resetPasswordForEmail(
        email,
        { redirectTo: redirectUrl() }
      );

      if (error) throw error;

      authMessage(
        "Se o endereço estiver cadastrado, você receberá as instruções."
      );

    } catch (error) {
      console.error("Erro de recuperação:", error);
      authMessage(error.message || "Falha ao enviar o e-mail.");
    }
  }

  async function showBook(id, local = false) {
    let book;

    try {
      if (local) {
        if (!sb) return;

        const { data, error } = await sb
          .from("library_books")
          .select("*")
          .eq("id", id)
          .single();

        if (error) throw error;

        book = data;
      } else {
        book = state.books.find((item) => item.id === id);
      }

      if (!book) return;

      state.selected = book;

      const cover = book.cover_url || book.cover || "";
      const description =
        book.description || "Descrição não disponível.";

      $("bookDetails").innerHTML = `
        <div class="detail-layout">

          <div>
            ${
              cover
                ? `<img src="${esc(cover)}"
                    alt="Capa de ${esc(book.title)}">`
                : `<div class="cover-placeholder">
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
              ${esc(book.age_rating || (
                book.maturity === "MATURE"
                  ? "Marcado como adulto pelo Google Books"
                  : "Não informada"
              ))}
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
                      rel="noopener">Ver edição</a>`
                  : ""
              }
            </div>

            <p class="fine-print">
              A presença no Google Books não significa que o texto integral
              esteja liberado para distribuição.
            </p>

          </div>
        </div>
      `;

      $("bookDialog")?.showModal();

      $("readBook")?.addEventListener("click", () => {
        openReader(book);
      });

      $("requestBook")?.addEventListener("click", () => {
        toast(
          "O livro completo só será liberado quando houver arquivo autorizado."
        );
      });

    } catch (error) {
      console.error("Erro ao abrir livro:", error);
      toast("Não foi possível abrir os detalhes.");
    }
  }

  async function openReader(book) {
    if (!sb || !state.user) {
      toast("Entre na sua conta para ler.");
      return;
    }

    try {
      const { data, error } = await sb
        .from("library_books")
        .select("content_text")
        .eq("id", book.id)
        .single();

      if (error || !data?.content_text) {
        toast("O texto autorizado ainda não foi adicionado.");
        return;
      }

      $("bookDialog")?.close();

      if ($("readerTitle")) {
        $("readerTitle").textContent = book.title;
      }

      state.pages = splitPages(data.content_text);
      state.page = 0;

      const content = $("readerContent");

      if (content) {
        content.textContent = data.content_text;
      }

      setReaderMode("scroll");

      $("readerDialog")?.showModal();

      await saveProgress(book.id, 1, 0);

    } catch (error) {
      console.error("Erro no leitor:", error);
      toast("Não foi possível abrir este livro.");
    }
  }

  function splitPages(content) {
    const paragraphs = content.split(/\n\s*\n/);
    const pages = [];
    let page = "";

    for (const paragraph of paragraphs) {
      if ((page + paragraph).length > 1800 && page) {
        pages.push(page.trim());
        page = "";
      }

      page += paragraph + "\n\n";
    }

    if (page) pages.push(page.trim());

    return pages;
  }

  function setReaderMode(mode) {
    state.readerMode = mode;

    $("readerContent")?.classList.toggle(
      "page-mode",
      mode === "pages"
    );

    $("pageControls")?.classList.toggle(
      "hidden",
      mode !== "pages"
    );

    if ($("readerModeLabel")) {
      $("readerModeLabel").textContent =
        mode === "pages"
          ? "Leitura por páginas"
          : "Rolagem contínua";
    }

    if (mode === "pages") {
      renderPage();
    }
  }

  function renderPage() {
    if ($("readerContent")) {
      $("readerContent").textContent =
        state.pages[state.page] || "";
    }

    if ($("pageCounter")) {
      $("pageCounter").textContent =
        `Página ${state.page + 1} de ${state.pages.length}`;
    }
  }

  async function saveProgress(bookId, page, scroll) {
    if (!sb || !state.user) return;

    const { error } = await sb
      .from("reading_progress")
      .upsert(
        {
          user_id: state.user.id,
          book_id: bookId,
          reading_mode: state.readerMode,
          current_page: page,
          scroll_position: scroll,
          updated_at: new Date().toISOString()
        },
        { onConflict: "user_id,book_id" }
      );

    if (error) {
      console.error("Erro ao salvar progresso:", error);
    }
  }

  function bind() {
    if ($("year")) {
      $("year").textContent = new Date().getFullYear();
    }

    $("searchForm")?.addEventListener("submit", (event) => {
      event.preventDefault();

      const query = $("searchInput")?.value.trim() || "";

      if (query) searchBooks(query);
    });

    $("categoryChips")?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-query]");

      if (!button) return;

      document.querySelectorAll(".chip").forEach((chip) => {
        chip.classList.toggle("active", chip === button);
      });

      searchBooks(button.dataset.query);
    });

    $("bookGrid")?.addEventListener("click", (event) => {
      const item = event.target.closest("[data-book]");

      if (item) showBook(item.dataset.book);
    });

    $("libraryGrid")?.addEventListener("click", (event) => {
      const item = event.target.closest("[data-book]");

      if (item) showBook(item.dataset.book, true);
    });

    $("loginOpen")?.addEventListener("click", () => {
      openAuth("login");
    });

    $("signupOpen")?.addEventListener("click", () => {
      openAuth("signup");
    });

    $("switchAuth")?.addEventListener("click", () => {
      openAuth(
        state.mode === "signup" ? "login" : "signup"
      );
    });

    $("authForm")?.addEventListener("submit", submitAuth);

    $("forgotPassword")?.addEventListener(
      "click",
      forgotPassword
    );

    $("logoutBtn")?.addEventListener("click", async () => {
      if (!sb) return;

      try {
        const { error } = await sb.auth.signOut();

        if (error) throw error;

        await updateSession();

        toast("Você saiu da conta.");

      } catch (error) {
        console.error("Erro ao sair:", error);
        toast("Não foi possível sair da conta.");
      }
    });

    document.querySelectorAll("[data-close]").forEach((button) => {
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
        setTimeout(updateSession, 0);
      });
    }
  }

  function particles() {
    const canvas = $("particles");

    if (!canvas || !canvas.getContext) return;

    const context = canvas.getContext("2d");

    if (!context) return;

    let dots = [];

    function resize() {
      const ratio = window.devicePixelRatio || 1;

      canvas.width = window.innerWidth * ratio;
      canvas.height = window.innerHeight * ratio;

      context.setTransform(ratio, 0, 0, ratio, 0, 0);

      dots = Array.from({ length: 65 }, () => ({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: Math.random() * 1.5 + 0.3,
        v: Math.random() * 0.22 + 0.04
      }));
    }

    function draw() {
      context.clearRect(
        0,
        0,
        window.innerWidth,
        window.innerHeight
      );

      context.fillStyle = "#e5c77e";

      dots.forEach((dot) => {
        dot.y -= dot.v;

        if (dot.y < 0) {
          dot.y = window.innerHeight;
        }

        context.globalAlpha = 0.25;

        context.beginPath();
        context.arc(
          dot.x,
          dot.y,
          dot.r,
          0,
          Math.PI * 2
        );
        context.fill();
      });

      context.globalAlpha = 1;

      requestAnimationFrame(draw);
    }

    window.addEventListener("resize", resize);

    resize();
    draw();
  }

  try {
    bind();
    particles();
    updateSession();
    searchBooks();
  } catch (error) {
    console.error("Erro ao iniciar BOOKVERSE:", error);
    toast("Ocorreu um erro ao iniciar o site.");
  }

  if (!configured) {
    console.warn("Confira as configurações do Supabase em config.js.");
  } else if (!sb) {
    console.error("A biblioteca Supabase não foi carregada.");
  }

})();
