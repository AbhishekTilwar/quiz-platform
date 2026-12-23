import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { auth, db } from "./firebase";
import "./App.css";

const categories = [
  ["Sports", "⚽"],
  ["Geography", "🗺️"],
  ["Music", "🎵"],
  ["Movies", "🎬"],
  ["Television", "📺"],
  ["Just for Fun", "🙂"],
  ["Miscellaneous", "❔"],
  ["History", "🔺"],
];

const formatTime = (seconds) => {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
};

function App() {
  const [view, setView] = useState(
    window.location.pathname === "/login-admin" ? "admin" : "catalog"
  );
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [selectedQuiz, setSelectedQuiz] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [questionLoading, setQuestionLoading] = useState(false);
  const [questionError, setQuestionError] = useState("");
  const [removedImageQuestion, setRemovedImageQuestion] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [timeLeft, setTimeLeft] = useState(0);
  const [admin, setAdmin] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);

  useEffect(() => {
    const syncRoute = () =>
      setView(window.location.pathname === "/login-admin" ? "admin" : "catalog");
    window.addEventListener("popstate", syncRoute);
    return () => window.removeEventListener("popstate", syncRoute);
  }, []);

  useEffect(() => {
    const loadQuizzes = async () => {
      try {
        const snapshot = await getDocs(
          query(collection(db, "quizzes"), orderBy("createdAt", "desc"))
        );
        setQuizzes(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
      } catch (err) {
        setError(err.message || "Could not load quizzes.");
      } finally {
        setLoading(false);
      }
    };
    loadQuizzes();
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setAdmin(null);
        setAuthChecking(false);
        return;
      }
      try {
        const adminDoc = await getDoc(doc(db, "admins", user.uid));
        if (adminDoc.exists()) {
          setAdmin({ uid: user.uid, email: user.email });
        } else {
          await signOut(auth);
          setAdmin(null);
        }
      } catch (err) {
        setError(err.message);
        setAdmin(null);
      } finally {
        setAuthChecking(false);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (view !== "play" || timeLeft <= 0) return undefined;
    const timer = window.setInterval(() => {
      setTimeLeft((current) => {
        if (current <= 1) {
          window.clearInterval(timer);
          setView("results");
          return 0;
        }
        return current - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [view, timeLeft]);

  const filteredQuizzes = useMemo(() => {
    const term = search.trim().toLowerCase();
    return quizzes.filter((quiz) => {
      const categoryMatches =
        activeCategory === "All" || quiz.category === activeCategory;
      const searchMatches =
        !term ||
        quiz.title?.toLowerCase().includes(term) ||
        quiz.category?.toLowerCase().includes(term);
      return categoryMatches && searchMatches;
    });
  }, [activeCategory, quizzes, search]);

  const categoryCounts = useMemo(
    () =>
      Object.fromEntries(
        categories.map(([name]) => [
          name,
          quizzes.filter((quiz) => quiz.category === name).length,
        ])
      ),
    [quizzes]
  );

  const startQuiz = async (quiz) => {
    setSelectedQuiz(quiz);
    setQuestions([]);
    setAnswers([]);
    setCurrentIndex(0);
    setQuestionError("");
    setRemovedImageQuestion(false);
    setQuestionLoading(true);
    setView("play");
    try {
      const snapshot = await getDocs(
        collection(db, "quizzes", quiz.id, "questions")
      );
      const seen = new Set();
      const uniqueQuestions = [];
      for (const item of snapshot.docs) {
        const data = { id: item.id, ...item.data() };
        const key = (data.question || "").trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        uniqueQuestions.push(data);
      }
      const maxCount = Number(quiz.questionCount);
      const finalQuestions =
        maxCount > 0 ? uniqueQuestions.slice(0, maxCount) : uniqueQuestions;
      setQuestions(finalQuestions);
      const minutes = Number(quiz.durationMinutes) || 5;
      setTimeLeft(minutes * 60);
    } catch (err) {
      setQuestionError(err.message || "Could not load questions.");
    } finally {
      setQuestionLoading(false);
    }
  };

  const chooseAnswer = (answer) => {
    setAnswers((current) => {
      const next = [...current];
      next[currentIndex] = answer;
      return next;
    });
  };

  const removeQuestionWithBrokenImage = () => {
    setRemovedImageQuestion(true);
    if (questions.length === 1) {
      setQuestionError("The question image could not be loaded and the question was removed.");
    }
    setQuestions((current) => {
      const next = current.filter((_, index) => index !== currentIndex);
      if (currentIndex >= next.length) {
        setCurrentIndex(Math.max(0, next.length - 1));
      }
      return next;
    });
  };

  const nextQuestion = () => {
    if (currentIndex === questions.length - 1) {
      setView("results");
    } else {
      setCurrentIndex((index) => index + 1);
    }
  };

  const score = questions.reduce(
    (total, question, index) =>
      total + (answers[index] === question.correctAnswer ? 1 : 0),
    0
  );

  const goCatalog = () => {
    window.history.pushState({}, "", "/");
    setView("catalog");
    setSelectedQuiz(null);
    setQuestions([]);
    setAnswers([]);
  };

  if (view === "play") {
    return (
      <QuizPlayer
        quiz={selectedQuiz}
        questions={questions}
        loading={questionLoading}
        error={questionError}
        currentIndex={currentIndex}
        answers={answers}
        timeLeft={timeLeft}
        chooseAnswer={chooseAnswer}
        nextQuestion={nextQuestion}
        removeBrokenImageQuestion={removeQuestionWithBrokenImage}
        removedImageQuestion={removedImageQuestion}
        goCatalog={goCatalog}
      />
    );
  }

  if (view === "results") {
    return (
      <Results
        quiz={selectedQuiz}
        questions={questions}
        answers={answers}
        score={score}
        retry={() => startQuiz(selectedQuiz)}
        goCatalog={goCatalog}
      />
    );
  }

  if (view === "admin") {
    return (
      <AdminPortal
        admin={admin}
        authChecking={authChecking}
        quizzes={quizzes}
        onAdminChange={setAdmin}
        goCatalog={goCatalog}
        setError={setError}
      />
    );
  }

  return (
    <div className="app-shell">
      <div className="ambient-shapes" aria-hidden="true">
        <span className="shape shape-1">✦</span>
        <span className="shape shape-2">●</span>
        <span className="shape shape-3">▲</span>
        <span className="shape shape-4">★</span>
        <span className="shape shape-5">◆</span>
      </div>
      <Header
        search={search}
        setSearch={setSearch}
        setActiveCategory={setActiveCategory}
      />

      <main>
        <section className="catalog-heading">
          <div>
            <span className="hero-pill">✨ Play • Learn • Level Up</span>
            <h1>Quizora Quiz Categories</h1>
            <p>Discover popular quizzes, test your instincts, and chase high scores.</p>
          </div>
          <button
            className="random-button"
            onClick={() => {
              if (quizzes.length) startQuiz(quizzes[Math.floor(Math.random() * quizzes.length)]);
            }}
          >
            <span className="dice-icon">🎲</span> Surprise Me
          </button>
        </section>

        {error && <div className="error-banner">{error}</div>}

        <section className="category-grid">
          {categories.map(([name, icon]) => (
            <button
              className="category-card"
              key={name}
              onClick={() => {
                setActiveCategory(name);
                document.getElementById("quiz-list")?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              <div className="category-title">
                <span>{icon}</span>
                <strong>{name}</strong>
                <b>›</b>
              </div>
              <div className="category-preview">
                {quizzes
                  .filter((quiz) => quiz.category === name)
                  .slice(0, 4)
                  .map((quiz) => (
                    <div key={quiz.id}>
                      <span>{quiz.title}</span>
                      <small>{quiz.questionCount || "?"}</small>
                    </div>
                  ))}
                {!quizzes.some((quiz) => quiz.category === name) && (
                  <div className="empty-category">No quizzes yet</div>
                )}
              </div>
              <div className="category-count">
                {categoryCounts[name]} quizzes
              </div>
            </button>
          ))}
        </section>

        <section className="quiz-list-section" id="quiz-list">
          <div className="list-heading">
            <div>
              <span className="section-label">Newest quizzes</span>
              <h2>{activeCategory === "All" ? "All quizzes" : activeCategory}</h2>
            </div>
            <div className="filter-buttons">
              {["All", ...categories.map(([name]) => name)].map((name) => (
                <button
                  className={activeCategory === name ? "active" : ""}
                  key={name}
                  onClick={() => setActiveCategory(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="loading-state">Loading quizzes…</div>
          ) : filteredQuizzes.length ? (
            <div className="quiz-grid">
              {filteredQuizzes.map((quiz) => (
                <article className="quiz-card" key={quiz.id}>
                  <div className="quiz-card-icon">{quiz.icon || "🧩"}</div>
                  <div className="quiz-card-copy">
                    <span>{quiz.category}</span>
                    <h3>{quiz.title}</h3>
                    <p>{quiz.description || "A fresh challenge for curious minds."}</p>
                    <div className="quiz-card-meta">
                      <small>{quiz.questionCount || "?"} questions</small>
                      <small>{quiz.durationMinutes || 5} min</small>
                    </div>
                    <button onClick={() => startQuiz(quiz)}>Play now →</button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <span>🔎</span>
              <h3>No quizzes found</h3>
              <p>Try another search or category.</p>
              <button
                onClick={() => {
                  setSearch("");
                  setActiveCategory("All");
                }}
              >
                Clear filters
              </button>
            </div>
          )}
        </section>
      </main>

      <footer>
        <strong>Quizora</strong>
        <span>Play curious. Think different.</span>
      </footer>
    </div>
  );
}

function Header({ search, setSearch, setActiveCategory }) {
  const submitSearch = (event) => {
    event.preventDefault();
    setActiveCategory("All");
    document.getElementById("quiz-list")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  return (
    <header className="site-header">
      <div className="header-main">
        <button className="menu-button" aria-label="Menu">☰</button>
        <button className="brand" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
          <span>Q</span>
          Quizora
        </button>
        <nav>
          <button>Quizzes</button>
          <button>Trivia Nights</button>
        </nav>
        <form className="header-search" onSubmit={submitSearch}>
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setActiveCategory("All");
            }}
            placeholder="Search Quizora"
            aria-label="Search quizzes"
          />
          <button type="submit" aria-label="Search">⌕</button>
        </form>
      </div>
      <div className="header-subnav">
        <button>Categories</button>
        <button>Daily Games</button>
        <button>Newest Quizzes</button>
        <button>Badges</button>
        <button>Quiz Lab</button>
      </div>
    </header>
  );
}

function QuizPlayer({
  quiz,
  questions,
  loading,
  error,
  currentIndex,
  answers,
  timeLeft,
  chooseAnswer,
  nextQuestion,
  removeBrokenImageQuestion,
  removedImageQuestion,
  goCatalog,
}) {
  const question = questions[currentIndex];
  const progressPercent = questions.length
    ? ((currentIndex + 1) / questions.length) * 100
    : 0;
  const isUrgent = timeLeft > 0 && timeLeft <= 30;
  const pickMessages = ["Locked in! 🎯", "Nice pick! ✨", "Ready to roll! 🚀", "Bold choice! ⚡"];
  const pickMessage = pickMessages[currentIndex % pickMessages.length];

  return (
    <div className="play-shell">
      <div className="ambient-shapes" aria-hidden="true">
        <span className="shape shape-1">✦</span>
        <span className="shape shape-2">●</span>
        <span className="shape shape-3">▲</span>
        <span className="shape shape-4">★</span>
      </div>
      <header className="play-header">
        <button className="brand" onClick={goCatalog}><span>Q</span>Quizora</button>
        <div>
          <strong>{quiz?.title}</strong>
          <small>{questions.length ? `Question ${currentIndex + 1} of ${questions.length}` : "Loading"}</small>
        </div>
        <span className={`timer${isUrgent ? " timer-urgent" : ""}`}>
          {isUrgent ? "🔥" : "◷"} {formatTime(timeLeft)}
        </span>
      </header>
      <main className="play-main">
        {loading ? (
          <div className="play-card loading-state">
            <span className="loader-emoji">🧩</span>
            <p>Shuffling your questions…</p>
          </div>
        ) : error ? (
          <div className="play-card error-state">{error}</div>
        ) : !question ? (
          <div className="play-card empty-state">
            <span>🧩</span>
            <h2>No questions yet</h2>
            <p>This quiz has no questions in Firebase.</p>
            <button onClick={goCatalog}>Back to quizzes</button>
          </div>
        ) : (
          <div className="play-card question-stage" key={question.id || currentIndex}>
            <div className="progress-bar">
              <span style={{ width: `${progressPercent}%` }} />
            </div>
            <div className="question-top-row">
              <span className="question-number">Question {currentIndex + 1}</span>
              {answers[currentIndex] && (
                <span className="pick-pill" key={answers[currentIndex]}>
                  {pickMessage}
                </span>
              )}
            </div>
            <h1>{question.question}</h1>
            {question.imageUrl && (
              <div className="question-image">
                <img
                  src={question.imageUrl}
                  alt=""
                  onError={removeBrokenImageQuestion}
                />
              </div>
            )}
            {removedImageQuestion && (
              <div className="question-notice">
                A question with an unavailable image was removed.
              </div>
            )}
            <div className="answer-grid">
              {(question.options || []).map((option, index) => (
                <button
                  key={option}
                  style={{ "--i": index }}
                  className={`answer-option option-tone-${index % 4}${
                    answers[currentIndex] === option ? " selected" : ""
                  }`}
                  onClick={() => chooseAnswer(option)}
                >
                  <span className="option-badge">{String.fromCharCode(65 + index)}</span>
                  <span className="option-text">{option}</span>
                  {answers[currentIndex] === option && <em className="option-check">✓</em>}
                </button>
              ))}
            </div>
            <button
              className="next-button"
              disabled={!answers[currentIndex]}
              onClick={nextQuestion}
            >
              {currentIndex === questions.length - 1 ? "Finish quiz 🎉" : "Next question →"}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

function Results({ quiz, questions, answers, score, retry, goCatalog }) {
  const percent = questions.length ? Math.round((score / questions.length) * 100) : 0;
  const rank =
    percent >= 90
      ? { label: "Quiz Wizard", icon: "🏆", note: "Unstoppable — you crushed it!" }
      : percent >= 70
      ? { label: "Sharp Mind", icon: "⚡", note: "Excellent work — your knowledge is sharp." }
      : percent >= 40
      ? { label: "Rising Star", icon: "🌟", note: "Solid run — one more round and you'll ace it." }
      : { label: "Curious Explorer", icon: "🧭", note: "Good effort — every quiz makes you sharper." };

  const confettiPieces = Array.from({ length: 24 }, (_, idx) => idx);

  return (
    <div className="results-shell">
      {percent >= 50 && (
        <div className="confetti-layer" aria-hidden="true">
          {confettiPieces.map((piece) => (
            <span
              key={piece}
              className="confetti-piece"
              style={{
                "--x": `${(piece * 4.3) % 100}%`,
                "--delay": `${(piece % 8) * 0.18}s`,
                "--dur": `${2.6 + (piece % 5) * 0.45}s`,
                "--hue": `${(piece * 47) % 360}`,
              }}
            />
          ))}
        </div>
      )}
      <header className="play-header">
        <button className="brand" onClick={goCatalog}><span>Q</span>Quizora</button>
        <strong>Quiz results</strong>
        <span />
      </header>
      <main className="results-main">
        <div className="result-card">
          <span className="result-icon">{rank.icon}</span>
          <span className="rank-badge">{rank.label}</span>
          <h1>{quiz?.title}</h1>
          <div className="score-ring" style={{ "--score": `${percent * 3.6}deg` }}>
            <div><strong>{percent}%</strong><small>{score}/{questions.length}</small></div>
          </div>
          <p>{rank.note}</p>
          {questions.length > 0 && (
            <div className="result-strip" aria-label="Answer summary">
              {questions.map((q, idx) => {
                const correct = answers[idx] === q.correctAnswer;
                return (
                  <span
                    key={q.id || idx}
                    className={`strip-dot ${correct ? "is-correct" : "is-wrong"}`}
                    title={`Q${idx + 1}: ${correct ? "Correct" : "Missed"}`}
                  >
                    {idx + 1}
                  </span>
                );
              })}
            </div>
          )}
          <div className="result-actions">
            <button onClick={retry}>Play again ↻</button>
            <button onClick={goCatalog}>Explore quizzes</button>
          </div>
        </div>
      </main>
    </div>
  );
}

function AdminPortal({ admin, authChecking, quizzes, onAdminChange, goCatalog, setError }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [selectedQuizId, setSelectedQuizId] = useState("");
  const [status, setStatus] = useState("");
  const [quizOptions, setQuizOptions] = useState(quizzes);
  const [quizForm, setQuizForm] = useState({
    title: "",
    category: "Sports",
    description: "",
    durationMinutes: 5,
    questionCount: 10,
    icon: "🧩",
  });
  const [questionForm, setQuestionForm] = useState({
    question: "",
    option1: "",
    option2: "",
    option3: "",
    option4: "",
    correctAnswer: "",
    imageUrl: "",
  });

  useEffect(() => setQuizOptions(quizzes), [quizzes]);

  const login = async (event) => {
    event.preventDefault();
    setLoginError("");
    setLoginBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      setLoginError(
        err.code === "auth/invalid-credential"
          ? "Email or password is incorrect."
          : err.message
      );
    } finally {
      setLoginBusy(false);
    }
  };

  const resetPassword = async () => {
    setLoginError("");
    if (!email) {
      setLoginError("Enter your admin email first.");
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email);
      setLoginError("Password reset email sent.");
    } catch (err) {
      setLoginError(err.message);
    }
  };

  const createQuiz = async (event) => {
    event.preventDefault();
    setStatus("");
    try {
      const ref = doc(collection(db, "quizzes"));
      await setDoc(ref, {
        ...quizForm,
        durationMinutes: Number(quizForm.durationMinutes),
        questionCount: Number(quizForm.questionCount),
        createdAt: serverTimestamp(),
      });
      setSelectedQuizId(ref.id);
      setQuizOptions((current) => [
        { id: ref.id, title: quizForm.title },
        ...current,
      ]);
      setStatus("Quiz created. Add questions below.");
      setQuizForm({ ...quizForm, title: "", description: "" });
    } catch (err) {
      setError(err.message);
    }
  };

  const addQuestion = async (event) => {
    event.preventDefault();
    setStatus("");
    if (!selectedQuizId) {
      setStatus("Select or create a quiz first.");
      return;
    }
    try {
      const options = [
        questionForm.option1,
        questionForm.option2,
        questionForm.option3,
        questionForm.option4,
      ].filter(Boolean);
      const ref = doc(collection(db, "quizzes", selectedQuizId, "questions"));
      await setDoc(ref, {
        question: questionForm.question,
        options,
        correctAnswer: questionForm.correctAnswer,
        imageUrl: questionForm.imageUrl.trim() || null,
        createdAt: serverTimestamp(),
      });
      setQuestionForm({
        question: "",
        option1: "",
        option2: "",
        option3: "",
        option4: "",
        correctAnswer: "",
        imageUrl: "",
      });
      setStatus("Question added.");
    } catch (err) {
      setError(err.message);
    }
  };

  if (authChecking) return <div className="admin-loading">Checking admin access…</div>;

  if (!admin) {
    return (
      <div className="admin-login-shell">
        <button className="brand" onClick={goCatalog}><span>Q</span>Quizora</button>
        <form className="admin-login" onSubmit={login}>
          <span className="section-label">Admin access</span>
          <h1>Sign in to manage quizzes</h1>
          <p>Only Firebase users listed in the admins collection can enter.</p>
          <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          {loginError && <div className="form-error">{loginError}</div>}
          <button type="submit" disabled={loginBusy}>
            {loginBusy ? "Signing in…" : "Sign in"}
          </button>
          <button type="button" className="text-button" onClick={resetPassword}>
            Reset password
          </button>
          <button type="button" className="text-button" onClick={goCatalog}>Back to quizzes</button>
        </form>
      </div>
    );
  }

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <button className="brand" onClick={goCatalog}><span>Q</span>Quizora</button>
        <div>
          <strong>Admin portal</strong>
          <small>{admin.email}</small>
        </div>
        <button onClick={() => signOut(auth)}>Sign out</button>
      </header>
      <main className="admin-main">
        <div className="admin-intro">
          <span className="section-label">Quiz management</span>
          <h1>Create quizzes and questions</h1>
          <p>Changes appear on the public quiz catalog immediately.</p>
          {status && <div className="status-banner">{status}</div>}
        </div>
        <div className="admin-grid">
          <form className="admin-form" onSubmit={createQuiz}>
            <h2>1. Create a quiz</h2>
            <label>Title<input value={quizForm.title} onChange={(e) => setQuizForm({ ...quizForm, title: e.target.value })} required /></label>
            <label>Category<select value={quizForm.category} onChange={(e) => setQuizForm({ ...quizForm, category: e.target.value })}>{categories.map(([name]) => <option key={name}>{name}</option>)}</select></label>
            <label>Description<textarea value={quizForm.description} onChange={(e) => setQuizForm({ ...quizForm, description: e.target.value })} required /></label>
            <div className="form-row">
              <label>Duration (min)<input type="number" min="1" value={quizForm.durationMinutes} onChange={(e) => setQuizForm({ ...quizForm, durationMinutes: e.target.value })} /></label>
              <label>Question count<input type="number" min="1" value={quizForm.questionCount} onChange={(e) => setQuizForm({ ...quizForm, questionCount: e.target.value })} /></label>
            </div>
            <label>Icon<input value={quizForm.icon} onChange={(e) => setQuizForm({ ...quizForm, icon: e.target.value })} /></label>
            <button type="submit">Create quiz</button>
          </form>

          <form className="admin-form" onSubmit={addQuestion}>
            <h2>2. Add questions</h2>
            <label>Quiz<select value={selectedQuizId} onChange={(e) => setSelectedQuizId(e.target.value)}><option value="">Select a quiz</option>{quizOptions.map((quiz) => <option key={quiz.id} value={quiz.id}>{quiz.title}</option>)}</select></label>
            <label>Question<textarea value={questionForm.question} onChange={(e) => setQuestionForm({ ...questionForm, question: e.target.value })} required /></label>
            <label>Image URL <span className="optional-label">(optional)</span><input type="url" value={questionForm.imageUrl} onChange={(e) => setQuestionForm({ ...questionForm, imageUrl: e.target.value })} placeholder="https://example.com/image.jpg" /></label>
            {[1, 2, 3, 4].map((number) => (
              <label key={number}>Option {number}<input value={questionForm[`option${number}`]} onChange={(e) => setQuestionForm({ ...questionForm, [`option${number}`]: e.target.value })} required /></label>
            ))}
            <label>Correct answer<select value={questionForm.correctAnswer} onChange={(e) => setQuestionForm({ ...questionForm, correctAnswer: e.target.value })} required><option value="">Select correct option</option>{[questionForm.option1, questionForm.option2, questionForm.option3, questionForm.option4].filter(Boolean).map((option) => <option key={option}>{option}</option>)}</select></label>
            <button type="submit">Add question</button>
          </form>
        </div>
      </main>
    </div>
  );
}

export default App;
