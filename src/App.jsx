import React, { useState, useEffect, useMemo } from "react";
import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, signInAnonymously } from "firebase/auth";
import {
  getFirestore,
  collection,
  addDoc,
  query,
  orderBy,
  onSnapshot,
  deleteDoc,
  updateDoc,
  doc,
  Timestamp,
} from "firebase/firestore";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Legend,
  Tooltip as RechartsTooltip,
} from "recharts";
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  PlusCircle,
  List,
  Download,
  Trash2,
  Smile,
  ShoppingBag,
  Tag,
  Coins,
  PenTool,
  X,
  Save,
  Settings,
  Users,
  UserCircle,
} from "lucide-react";

// --- Firebase Initialization (ここを修正しました) ---

// ⚠️重要: ここにご自身のFirebaseプロジェクトの設定を貼り付けてください
// Firebaseコンソールの「プロジェクトの設定」→「マイアプリ」→「SDKの設定と構成」からコピーできます
const firebaseConfig = {
  apiKey: "AIzaSyDIlC47nJn9wKX0VKQ8whodxnuetoufoJ4",
  authDomain: "kakeibo-app-3d1dd.firebaseapp.com",
  projectId: "kakeibo-app-3d1dd",
  storageBucket: "kakeibo-app-3d1dd.firebasestorage.app",
  messagingSenderId: "576306316316",
  appId: "1:576306316316:web:42ecef0517fcc58ec78bd9"
};
// 設定が空のままだとエラーになるのを防ぐための簡易チェック
if (firebaseConfig.apiKey === "YOUR_API_KEY") {
  console.warn(
    "⚠️ Firebaseの設定が完了していません。コード内の firebaseConfig を書き換えてください。"
  );
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Canvas用の特殊IDを固定のIDに変更
const appId = "kakeibo-app-v1";

// --- Categories Definition ---
const CATEGORIES = [
  "生活食費",
  "生活必需品",
  "衣類費",
  "交際費",
  "娯楽費",
  "栞 関係",
  "翠月 関係",
  "娯楽費(勇貴)",
  "娯楽費(綾)",
  "その他",
];

const COLORS = [
  "#FF8042",
  "#00C49F",
  "#FFBB28",
  "#0088FE",
  "#8884d8",
  "#82ca9d",
  "#ffc658",
  "#8dd1e1",
  "#a4de6c",
  "#d0ed57",
];

// --- User List Definition ---
const USERS = ["勇貴", "綾", "栞", "翠月"];

// --- Helper Functions ---
const formatCurrency = (amount) => {
  return new Intl.NumberFormat("ja-JP", {
    style: "currency",
    currency: "JPY",
  }).format(amount);
};

const formatDate = (dateString) => {
  const date = new Date(dateString);
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
};

export default function KakeiboApp() {
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState("input"); // 'input' or 'list'
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);

  // Settings State
  const [isSettingsOpen, setIsSettingsOpen] = useState(true);

  // Default Shared ID set to 'Tkakeibo'
  const [sharedId, setSharedId] = useState(
    () => localStorage.getItem("kakeibo_shared_id") || "Tkakeibo"
  );
  const [userName, setUserName] = useState(
    () => localStorage.getItem("kakeibo_user_name") || ""
  );

  const [tempSharedId, setTempSharedId] = useState(
    () => localStorage.getItem("kakeibo_shared_id") || "Tkakeibo"
  );
  const [tempUserName, setTempUserName] = useState(
    () => localStorage.getItem("kakeibo_user_name") || ""
  );

  // Input Form State
  const [inputDate, setInputDate] = useState(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  });
  const [itemName, setItemName] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [remarks, setRemarks] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Editing State
  const [editingItem, setEditingItem] = useState(null);
  const [editDate, setEditDate] = useState("");
  const [editItemName, setEditItemName] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editRemarks, setEditRemarks] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);

  // List View State
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [showMonthPicker, setShowMonthPicker] = useState(false);

  // --- Auth & Data Fetching ---
  useEffect(() => {
    // Canvas用のトークン認証を削除し、通常の匿名ログインに変更
    signInAnonymously(auth).catch((error) => {
      console.error("Auth Error:", error);
    });

    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return () => unsubscribe();
  }, []);

  // Determine Collection Reference based on Shared ID
  const getCollectionRef = useMemo(() => {
    if (!user) return null;

    if (sharedId && sharedId.trim() !== "") {
      // Shared Mode
      const safeSharedId = sharedId.replace(/[^a-zA-Z0-9-_]/g, "");
      const collectionName = `expenses_${safeSharedId}`;
      // Canvas固有のパス構造を少し簡略化して汎用的にしました
      return collection(
        db,
        "kakeibo_data",
        appId,
        "shared_books",
        collectionName,
        "records"
      );
    } else {
      // Private Mode
      return collection(
        db,
        "kakeibo_data",
        appId,
        "users",
        user.uid,
        "expenses"
      );
    }
  }, [user, sharedId]);

  useEffect(() => {
    if (!user || !getCollectionRef) return;

    setLoading(true);
    const q = query(getCollectionRef, orderBy("date", "desc"));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));
        setExpenses(data);
        setLoading(false);
      },
      (error) => {
        console.error("Error fetching data:", error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user, getCollectionRef]);

  // --- Handlers ---

  const handleOpenSettings = () => {
    setTempSharedId(sharedId);
    setTempUserName(userName);
    setIsSettingsOpen(true);
  };

  const handleSaveSettings = () => {
    setSharedId(tempSharedId);
    setUserName(tempUserName);
    localStorage.setItem("kakeibo_shared_id", tempSharedId);
    localStorage.setItem("kakeibo_user_name", tempUserName);
    setIsSettingsOpen(false);

    if (tempSharedId !== sharedId) {
      alert("データ保存先を切り替えました");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!amount || !itemName || !getCollectionRef) return;
    setIsSubmitting(true);

    try {
      await addDoc(getCollectionRef, {
        date: inputDate,
        item: itemName,
        category,
        amount: Number(amount),
        remarks,
        createdBy: userName || "匿名",
        createdAt: Timestamp.now(),
      });

      setItemName("");
      setAmount("");
      setRemarks("");
      alert("保存しました！✨");
    } catch (error) {
      console.error("Error adding document: ", error);
      alert("保存に失敗しました。設定を確認してください。");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditClick = (expense) => {
    setEditingItem(expense);
    setEditDate(expense.date);
    setEditItemName(expense.item);
    setEditCategory(expense.category);
    setEditAmount(expense.amount);
    setEditRemarks(expense.remarks || "");
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editAmount || !editItemName || !editingItem || !getCollectionRef)
      return;
    setIsUpdating(true);

    try {
      const docRef = doc(getCollectionRef, editingItem.id);

      await updateDoc(docRef, {
        date: editDate,
        item: editItemName,
        category: editCategory,
        amount: Number(editAmount),
        remarks: editRemarks,
        updatedAt: Timestamp.now(),
      });
      setEditingItem(null);
    } catch (error) {
      console.error("Error updating document: ", error);
      alert("更新に失敗しました。");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = async (id, e) => {
    e.stopPropagation();
    if (!confirm("このデータを削除してもよろしいですか？")) return;
    try {
      const docRef = doc(getCollectionRef, id);
      await deleteDoc(docRef);
    } catch (error) {
      console.error("Error deleting document: ", error);
    }
  };

  const handleDownloadCSV = () => {
    const header = [
      "購入日",
      "品名",
      "カテゴリ",
      "金額",
      "購入サイト(備考)",
      "入力者",
    ];
    const rows = expenses.map((e) => [
      e.date,
      e.item,
      e.category,
      e.amount,
      e.remarks,
      e.createdBy || "",
    ]);

    const csvContent = [
      header.join(","),
      ...rows.map((row) => row.map((cell) => `"${cell}"`).join(",")),
    ].join("\n");

    const blob = new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), csvContent], {
      type: "text/csv;charset=utf-8;",
    });
    const link = document.createElement("a");
    if (link.download !== undefined) {
      const url = URL.createObjectURL(blob);
      link.setAttribute("href", url);
      link.setAttribute(
        "download",
        `kakeibo_export_${new Date().toISOString().slice(0, 10)}.csv`
      );
      link.style.visibility = "hidden";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  // --- Derived State for List View ---

  const filteredExpenses = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    return expenses.filter((e) => {
      const d = new Date(e.date);
      return d.getFullYear() === year && d.getMonth() === month;
    });
  }, [expenses, currentMonth]);

  const totalAmount = useMemo(() => {
    return filteredExpenses.reduce((sum, item) => sum + item.amount, 0);
  }, [filteredExpenses]);

  const chartData = useMemo(() => {
    const data = {};
    filteredExpenses.forEach((item) => {
      if (!data[item.category]) data[item.category] = 0;
      data[item.category] += item.amount;
    });
    return Object.keys(data)
      .map((key) => ({
        name: key,
        value: data[key],
      }))
      .filter((item) => item.value > 0);
  }, [filteredExpenses]);

  // --- Navigation Helpers ---

  const changeMonth = (offset) => {
    const newDate = new Date(currentMonth);
    newDate.setMonth(newDate.getMonth() + offset);
    setCurrentMonth(newDate);
  };

  const handleMonthChange = (e) => {
    const parts = e.target.value.split("-");
    if (parts.length === 2) {
      const newDate = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
      setCurrentMonth(newDate);
    }
    setShowMonthPicker(false);
  };

  // --- UI Components ---

  if (loading && !isSettingsOpen) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-yellow-50">
        <div className="animate-bounce text-4xl">💰</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-yellow-50 font-sans text-slate-700 safe-area-bottom pb-20">
      {/* Header */}
      <div className="bg-gradient-to-r from-orange-400 to-pink-500 text-white shadow-lg sticky top-0 z-10 safe-area-top rounded-b-[2.5rem]">
        <div className="max-w-md mx-auto p-4 pb-6">
          <div className="flex justify-between items-center mb-5">
            <h1 className="text-xl font-bold flex items-center gap-2">
              <Smile size={28} className="text-yellow-200" />
              <span className="tracking-wider">ネット購入品記録</span>
            </h1>
            <div className="flex gap-2">
              <button
                onClick={handleDownloadCSV}
                className="bg-white/20 hover:bg-white/30 p-2 rounded-full transition backdrop-blur-sm"
                title="CSVダウンロード"
              >
                <Download size={18} />
              </button>
              <button
                onClick={handleOpenSettings}
                className={`bg-white/20 hover:bg-white/30 p-2 rounded-full transition backdrop-blur-sm ${
                  sharedId ? "ring-2 ring-yellow-300" : ""
                }`}
                title="設定"
              >
                <Settings size={18} />
              </button>
            </div>
          </div>

          {/* Top Tabs */}
          <div className="bg-black/10 p-1.5 rounded-full flex backdrop-blur-md">
            <button
              onClick={() => setActiveTab("input")}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-full text-sm font-bold transition-all duration-300 ${
                activeTab === "input"
                  ? "bg-white text-orange-500 shadow-md transform scale-100"
                  : "text-white hover:bg-white/10"
              }`}
            >
              <PenTool size={16} /> 入力
            </button>
            <button
              onClick={() => setActiveTab("list")}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-full text-sm font-bold transition-all duration-300 ${
                activeTab === "list"
                  ? "bg-white text-pink-500 shadow-md transform scale-100"
                  : "text-white hover:bg-white/10"
              }`}
            >
              <List size={16} /> 一覧
            </button>
          </div>

          {/* Shared Mode Indicator */}
          {sharedId && (
            <div className="flex justify-center mt-2">
              <span className="text-xs bg-black/20 text-white px-3 py-1 rounded-full flex items-center gap-1">
                <Users size={12} /> 共有中: {sharedId}
              </span>
            </div>
          )}
        </div>
      </div>

      <main className="max-w-md mx-auto p-4 w-full">
        {activeTab === "input" ? (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Input Form */}
            <div className="bg-white rounded-[2rem] shadow-xl shadow-orange-100 p-6 md:p-8 mt-2 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-orange-300 to-pink-300"></div>

              <h2 className="text-center text-xl font-bold text-slate-700 mb-6 flex items-center justify-center gap-2">
                <span className="bg-orange-100 text-orange-500 p-2 rounded-full">
                  <ShoppingBag size={20} />
                </span>
                お買い物を記録
              </h2>

              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Date */}
                <div className="group">
                  <label className="block text-xs font-bold text-orange-400 mb-1.5 ml-2">
                    📅 日付
                  </label>
                  <div className="relative">
                    <input
                      type="date"
                      required
                      value={inputDate}
                      onChange={(e) => setInputDate(e.target.value)}
                      className="w-full p-4 bg-orange-50/50 border-2 border-transparent focus:border-orange-300 rounded-2xl focus:ring-0 focus:outline-none appearance-none text-base transition-colors font-bold text-slate-600"
                    />
                    <Calendar
                      className="absolute right-4 top-4 text-orange-300 pointer-events-none"
                      size={20}
                    />
                  </div>
                </div>

                {/* Item */}
                <div className="group">
                  <label className="block text-xs font-bold text-pink-400 mb-1.5 ml-2">
                    🖊️ 品名
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="ネットで購入したものは？"
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    className="w-full p-4 bg-pink-50/50 border-2 border-transparent focus:border-pink-300 rounded-2xl focus:ring-0 focus:outline-none text-base transition-colors placeholder-pink-200 font-bold text-slate-600"
                  />
                </div>

                {/* Category */}
                <div className="group">
                  <label className="block text-xs font-bold text-green-400 mb-1.5 ml-2">
                    🏷️ カテゴリ
                  </label>
                  <div className="relative">
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full p-4 bg-green-50/50 border-2 border-transparent focus:border-green-300 rounded-2xl focus:ring-0 focus:outline-none appearance-none text-base transition-colors font-bold text-slate-600"
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    <Tag
                      className="absolute right-4 top-4 text-green-300 pointer-events-none"
                      size={20}
                    />
                  </div>
                </div>

                {/* Amount */}
                <div className="group">
                  <label className="block text-xs font-bold text-blue-400 mb-1.5 ml-2">
                    💰 金額
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-4 text-blue-400 font-bold">
                      ¥
                    </span>
                    <input
                      type="number"
                      required
                      min="0"
                      placeholder="0"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="w-full p-4 pl-8 bg-blue-50/50 border-2 border-transparent focus:border-blue-300 rounded-2xl focus:ring-0 focus:outline-none text-base transition-colors font-bold text-slate-600 placeholder-blue-200"
                    />
                  </div>
                </div>

                {/* Remarks */}
                <div className="group">
                  <label className="block text-xs font-bold text-purple-400 mb-1.5 ml-2">
                    📝 備考（購入サイト等）
                  </label>
                  <textarea
                    rows={2}
                    placeholder="例：Amazon、楽天…"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    className="w-full p-4 bg-purple-50/50 border-2 border-transparent focus:border-purple-300 rounded-2xl focus:ring-0 focus:outline-none text-base transition-colors font-bold text-slate-600 placeholder-purple-200"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full bg-gradient-to-r from-orange-400 to-pink-500 hover:from-orange-500 hover:to-pink-600 text-white font-bold py-4 rounded-2xl shadow-lg shadow-orange-200 flex justify-center items-center gap-2 transform active:scale-95 transition-all"
                >
                  {isSubmitting ? (
                    "保存中..."
                  ) : (
                    <>
                      <PlusCircle size={22} /> 保存する！
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Link to List */}
            <div className="pb-10">
              <button
                onClick={() => setActiveTab("list")}
                className="w-full bg-white hover:bg-slate-50 text-slate-600 font-bold py-4 rounded-2xl shadow-md border-2 border-slate-100 flex items-center justify-center gap-2 transform active:scale-95 transition-all"
              >
                <List size={20} className="text-pink-400" />
                支出一覧を確認する
                <ChevronRight size={18} className="text-slate-400" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500">
            {/* List View */}

            <div className="flex justify-start md:hidden">
              <button
                onClick={() => setActiveTab("input")}
                className="text-orange-500 font-bold text-sm flex items-center gap-1 bg-white px-4 py-2 rounded-full shadow-sm border border-orange-100"
              >
                <ChevronLeft size={16} /> 入力へ戻る
              </button>
            </div>

            {/* Total Card */}
            <div className="bg-white rounded-[2rem] shadow-xl shadow-slate-200/50 p-6 text-center mt-2">
              <div className="flex items-center justify-between mb-2">
                <button
                  onClick={() => changeMonth(-1)}
                  className="p-3 bg-slate-50 hover:bg-slate-100 rounded-full transition active:scale-90 text-slate-400 hover:text-orange-500"
                >
                  <ChevronLeft size={24} />
                </button>

                <div className="relative">
                  <h2
                    onClick={() => setShowMonthPicker(!showMonthPicker)}
                    className="text-lg font-bold text-slate-700 cursor-pointer flex items-center gap-2 bg-slate-50 px-5 py-2 rounded-full hover:bg-slate-100 transition"
                  >
                    {currentMonth.getFullYear()}年 {currentMonth.getMonth() + 1}
                    月
                    <Calendar size={16} className="text-orange-400" />
                  </h2>
                  {showMonthPicker && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setShowMonthPicker(false)}
                      ></div>
                      <div className="absolute top-full left-1/2 transform -translate-x-1/2 mt-2 p-2 rounded-2xl shadow-xl z-30 bg-white border border-slate-100">
                        <input
                          type="month"
                          className="p-2 rounded-lg text-base outline-none"
                          value={`${currentMonth.getFullYear()}-${String(
                            currentMonth.getMonth() + 1
                          ).padStart(2, "0")}`}
                          onChange={handleMonthChange}
                          onBlur={() => setShowMonthPicker(false)}
                          autoFocus
                        />
                      </div>
                    </>
                  )}
                </div>

                <button
                  onClick={() => changeMonth(1)}
                  className="p-3 bg-slate-50 hover:bg-slate-100 rounded-full transition active:scale-90 text-slate-400 hover:text-orange-500"
                >
                  <ChevronRight size={24} />
                </button>
              </div>

              <div className="py-4">
                <p className="text-slate-400 text-xs font-bold tracking-widest mb-1 uppercase">
                  Total Expense
                </p>
                <p className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-orange-400 to-pink-500 tracking-tight">
                  {formatCurrency(totalAmount)}
                </p>
              </div>
            </div>

            {/* Pie Chart */}
            {chartData.length > 0 ? (
              <div className="bg-white rounded-[2rem] shadow-lg shadow-slate-200/50 p-6">
                <h3 className="text-sm font-bold text-slate-500 mb-4 flex items-center gap-2">
                  <div className="w-2 h-6 bg-pink-400 rounded-full"></div>
                  カテゴリ別割合
                </h3>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={chartData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={5}
                        dataKey="value"
                        stroke="none"
                      >
                        {chartData.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={COLORS[index % COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <text
                        x="50%"
                        y="50%"
                        textAnchor="middle"
                        dominantBaseline="middle"
                      >
                        <tspan
                          x="50%"
                          dy="-0.6em"
                          fontSize="12"
                          fill="#94a3b8"
                          fontWeight="bold"
                        >
                          Total
                        </tspan>
                        <tspan
                          x="50%"
                          dy="1.4em"
                          fontSize="18"
                          fill="#475569"
                          fontWeight="900"
                        >
                          {formatCurrency(totalAmount)}
                        </tspan>
                      </text>
                      <RechartsTooltip
                        formatter={(value) => formatCurrency(value)}
                        contentStyle={{
                          borderRadius: "12px",
                          border: "none",
                          boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
                        }}
                      />
                      <Legend iconType="circle" />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-[2rem] shadow-sm p-10 text-center text-slate-400 border-2 border-dashed border-slate-200">
                <Coins size={48} className="mx-auto mb-2 opacity-20" />
                <p className="font-bold">データがありません</p>
                <p className="text-xs mt-1">今月はまだ買い物をしていません</p>
              </div>
            )}

            {/* List */}
            <div className="bg-white rounded-[2rem] shadow-lg shadow-slate-200/50 overflow-hidden mb-8">
              <h3 className="text-sm font-bold text-slate-500 p-6 pb-2 flex items-center gap-2">
                <div className="w-2 h-6 bg-orange-400 rounded-full"></div>
                支出詳細{" "}
                <span className="text-[10px] font-normal text-slate-400 ml-2">
                  ※タップして編集
                </span>
              </h3>

              {filteredExpenses.length === 0 ? (
                <div className="p-8 text-center text-slate-400">
                  <p>データなし</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50">
                  {filteredExpenses.map((expense) => (
                    <div
                      key={expense.id}
                      onClick={() => handleEditClick(expense)}
                      className="p-5 hover:bg-orange-50/30 transition flex justify-between items-center group active:bg-orange-50 cursor-pointer"
                    >
                      <div className="flex-1 pr-2">
                        <div className="flex items-center flex-wrap gap-2 mb-1.5">
                          <span className="text-[10px] font-bold text-slate-400 bg-slate-100 px-2 py-1 rounded-md whitespace-nowrap">
                            {formatDate(expense.date)
                              .split("/")
                              .slice(1)
                              .join("/")}
                          </span>
                          <span className="text-[10px] font-bold text-pink-500 bg-pink-50 px-2 py-1 rounded-full whitespace-nowrap border border-pink-100">
                            {expense.category}
                          </span>
                          {/* Show Author if exists */}
                          {expense.createdBy && (
                            <span className="text-[10px] text-slate-400 flex items-center gap-0.5">
                              <UserCircle size={10} /> {expense.createdBy}
                            </span>
                          )}
                        </div>
                        <p className="font-bold text-slate-700 text-lg break-words leading-tight">
                          {expense.item}
                        </p>
                        {expense.remarks && (
                          <p className="text-xs text-slate-400 mt-1.5 break-words flex items-center gap-1">
                            <Tag size={10} /> {expense.remarks}
                          </p>
                        )}
                      </div>
                      <div className="text-right pl-2 shrink-0">
                        <p className="font-black text-slate-700 text-lg">
                          {formatCurrency(expense.amount)}
                        </p>
                        <button
                          onClick={(e) => handleDelete(expense.id, e)}
                          className="text-red-300 hover:text-red-500 mt-1 p-2 rounded-full hover:bg-red-50 transition opacity-100"
                          title="削除"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="h-10"></div>
          </div>
        )}

        {/* Edit Modal */}
        {editingItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
              onClick={() => setEditingItem(null)}
            ></div>
            <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto relative p-6 animate-in zoom-in-95 duration-200">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-bold text-slate-700 flex items-center gap-2">
                  <PenTool className="text-indigo-500" size={24} />
                  内容を編集
                </h3>
                <button
                  onClick={() => setEditingItem(null)}
                  className="p-2 bg-slate-100 rounded-full hover:bg-slate-200 transition"
                >
                  <X size={20} className="text-slate-500" />
                </button>
              </div>

              <form onSubmit={handleUpdate} className="space-y-4">
                <div className="group">
                  <label className="block text-xs font-bold text-orange-400 mb-1 ml-2">
                    📅 日付
                  </label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full p-3 bg-orange-50/50 rounded-xl focus:ring-0 outline-none font-bold text-slate-600"
                  />
                </div>

                <div className="group">
                  <label className="block text-xs font-bold text-pink-400 mb-1 ml-2">
                    🖊️ 品名
                  </label>
                  <input
                    type="text"
                    required
                    value={editItemName}
                    onChange={(e) => setEditItemName(e.target.value)}
                    className="w-full p-3 bg-pink-50/50 rounded-xl focus:ring-0 outline-none font-bold text-slate-600"
                  />
                </div>

                <div className="group">
                  <label className="block text-xs font-bold text-green-400 mb-1 ml-2">
                    🏷️ カテゴリ
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full p-3 bg-green-50/50 rounded-xl focus:ring-0 outline-none font-bold text-slate-600"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="group">
                  <label className="block text-xs font-bold text-blue-400 mb-1 ml-2">
                    💰 金額
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full p-3 bg-blue-50/50 rounded-xl focus:ring-0 outline-none font-bold text-slate-600"
                  />
                </div>

                <div className="group">
                  <label className="block text-xs font-bold text-purple-400 mb-1 ml-2">
                    📝 備考
                  </label>
                  <textarea
                    rows={2}
                    value={editRemarks}
                    onChange={(e) => setEditRemarks(e.target.value)}
                    className="w-full p-3 bg-purple-50/50 rounded-xl focus:ring-0 outline-none font-bold text-slate-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isUpdating}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3.5 rounded-xl flex justify-center items-center gap-2 mt-4 active:scale-95 transition-all shadow-lg shadow-indigo-200"
                >
                  {isUpdating ? (
                    "更新中..."
                  ) : (
                    <>
                      <Save size={20} /> 更新する
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Settings Modal */}
        {isSettingsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
              onClick={() => setIsSettingsOpen(false)}
            ></div>
            <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-sm relative p-6 animate-in zoom-in-95 duration-200">
              <div className="flex justify-between items-center mb-6 border-b border-slate-100 pb-4">
                <h3 className="text-lg font-bold text-slate-700 flex items-center gap-2">
                  <Settings className="text-slate-500" size={24} />
                  設定・共有
                </h3>
                <button
                  onClick={() => setIsSettingsOpen(false)}
                  className="p-2 bg-slate-100 rounded-full hover:bg-slate-200 transition"
                >
                  <X size={20} className="text-slate-500" />
                </button>
              </div>

              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-bold text-slate-600 mb-2">
                    👤 あなたの名前
                  </label>
                  <select
                    value={tempUserName}
                    onChange={(e) => setTempUserName(e.target.value)}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none appearance-none"
                  >
                    <option value="" disabled>
                      選択してください
                    </option>
                    {USERS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-400 mt-1">
                    履歴に誰が入力したか表示されます。
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-600 mb-2">
                    🔑 共有ID（合言葉）
                  </label>
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                    <input
                      type="text"
                      placeholder="例: family123"
                      value={tempSharedId}
                      onChange={(e) => setTempSharedId(e.target.value)}
                      className="w-full bg-transparent outline-none font-bold text-lg text-indigo-600 placeholder-slate-300"
                    />
                    <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                      家族や友人とこのIDを合わせると、同じデータを共有できます。
                      <br />
                      <span className="text-orange-400">
                        ※空欄の場合は自分だけの家計簿になります。
                      </span>
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleSaveSettings}
                  className="w-full bg-slate-800 hover:bg-slate-700 text-white font-bold py-3.5 rounded-xl flex justify-center items-center gap-2 shadow-lg active:scale-95 transition-all"
                >
                  <Save size={18} /> 設定を保存する
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
