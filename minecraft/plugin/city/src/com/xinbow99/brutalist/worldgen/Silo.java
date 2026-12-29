package com.xinbow99.brutalist.worldgen;

import net.minecraft.util.RandomSource;
import net.minecraft.world.level.block.state.BlockState;

/**
 * 穀倉：一組混凝土圓筒，頂上蓋著作業室。
 *
 * <h2>兩種樣式，可以混在同一格裡</h2>
 * <ul>
 *   <li><b>一排</b>：三到八個圓筒排成一列，彼此之間留幾格縫，頂上橫著一整條作業房，
 *       一端再立一座比較高的樓梯塔。這是穀倉最常見的樣子——**重複**本身就是它的表情，
 *       一整排一模一樣的筒子排到底，尺度是靠數量給的。</li>
 *   <li><b>巨筒</b>：一個或一對大得多的筒，頂上圍著一圈開滿窗的作業環。這一種靠的是
 *       單體的體積，所以絕不能跟前一種一樣高——它得高出一截，才不會讀成「比較胖的那幾個」。</li>
 * </ul>
 *
 * <p>兩種在同一格裡混著出現。真的糧庫就是這樣長出來的：先蓋一批，二十年後在旁邊
 * 加蓋更大的一座，舊的沒拆。一格裡只有一種樣式的話，那是規劃；混著才是**時間**。
 *
 * <h2>筒是空的</h2>
 * <p>筒身只有一層殼，裡面是空的。從外面看不出來——但如果你炸開一個洞進去，
 * 裡面是一個五十到一百格高、什麼都沒有的圓柱形空腔。穀倉本來就是這樣的東西。
 */
public final class Silo {

    /**
     * 一組筒。
     *
     * @param u      這一組的中心（相對街廓）
     * @param alongX 一排的排列方向
     * @param big    巨筒樣式
     * @param count  幾個筒
     * @param radius 筒的半徑
     * @param height 筒身到哪（不含頂上的作業室）
     * @param capH   頂上的作業室有幾格高
     * @param stair  一排的那一端多立一座樓梯塔，這是它高出來的格數；0 ＝ 沒有
     */
    private record Bank(int u, int v, boolean alongX, boolean big, int count,
                        int radius, int height, int capH, int stair) {
    }

    private final Bank[] banks;

    private Silo(Bank[] banks) {
        this.banks = banks;
    }

    /**
     * 擲一格穀倉。
     *
     * <p>把街廓切成幾個格位，每個格位各自擲一組——**每一組獨立決定自己是哪一種樣式**，
     * 這就是混合出現的來源，不必另外寫一條「要混合」的規則。
     */
    public static Silo roll(RandomSource r, int width, int depth) {
        // **兩組。** 本來是二到三組，但三組的時候每個格位只剩四十幾格寬，巨筒的半徑
        // 被壓到十四、一排的是十一——兩種樣式的尺寸差不多，「更巨大的那一種」就不存在了。
        // 兩組已經夠混：各自獨立擲樣式，將近一半的街廓會是一種一組
        int slots = 2;
        boolean split = width >= depth;
        Bank[] out = new Bank[slots];
        for (int i = 0; i < slots; i++) {
            int cw = split ? width / slots : width;
            int cd = split ? depth : depth / slots;
            int u = split ? cw / 2 + i * cw : width / 2;
            int v = split ? depth / 2 : cd / 2 + i * cd;
            out[i] = rollBank(r, u + r.nextInt(9) - 4, v + r.nextInt(9) - 4, cw, cd);
        }
        return new Silo(out);
    }

    private static Bank rollBank(RandomSource r, int u, int v, int cw, int cd) {
        // 兩種都沿著這個格位**比較長**的那一邊排。排在短邊上只擺得下一兩個，
        // 而一排的那種全部就是「一個接一個接一個」——數量不夠就沒有那件事了
        boolean alongX = cw >= cd;
        int run = Math.max(cw, cd);
        int wide = Math.min(cw, cd);

        if (r.nextInt(100) < 38) {
            // 巨筒。半徑是一排那種的兩倍上下——體積要明顯壓過去，不然它只是比較胖的幾個。
            // 個數由格位長度反推，免得一對巨筒溢出去撞到隔壁那一組
            int radius = Math.clamp(wide / 3, 15, 24);
            int count = Math.clamp(run / (radius * 2), 1, 2);
            return new Bank(u, v, alongX, true, count, radius,
                    72 + r.nextInt(38), 8 + r.nextInt(4), 0);
        }

        int radius = Math.clamp(wide / 2 - 3, 7, 11);
        int count = Math.clamp(run / (radius * 2 + GAP), 3, 8);
        return new Bank(u, v, alongX, false, count, radius,
                52 + r.nextInt(30), 9 + r.nextInt(5), 7 + r.nextInt(8));
    }

    /**
     * 一排的筒之間留幾格。
     *
     * <p>第一版是**貼在一起**的（間距正好等於直徑），結果整排讀成一片起伏的波浪牆，
     * 看不出是幾個獨立的筒。留幾格縫，每一支的輪廓線就回來了——這種東西的表情
     * 全在「一個接一個」，而那要先看得出「一個」。
     */
    private static final int GAP = 3;

    /** 要往上掃幾格。 */
    public int top() {
        int t = 8;
        for (Bank b : banks) t = Math.max(t, b.height() + b.capH() + b.stair() + 2);
        return t;
    }

    /**
     * 這一格是什麼，{@code null} ＝ 這裡沒有穀倉（交給鋪面）。
     *
     * @param u 相對街廓的座標，{@code h} 是離鋪面幾格
     */
    public BlockState blockAt(int u, int v, int h, Plot plot, int wx, int wy, int wz) {
        for (Bank b : banks) {
            BlockState state = bank(b, u - b.u(), v - b.v(), h, plot, wx, wy, wz);
            if (state != null) return state;
        }
        return null;
    }

    private BlockState bank(Bank b, int du, int dv, int h, Plot plot, int wx, int wy, int wz) {
        // 沿排列方向的座標，跟橫過去的座標。幾何只寫「沿 x 排」那一種
        int along = b.alongX() ? du : dv;
        int across = b.alongX() ? dv : du;

        int pitch = b.radius() * 2 + (b.big() ? 0 : GAP);
        int reach = pitch * b.count() / 2 + b.radius() + 2;
        if (Math.abs(along) > reach || Math.abs(across) > b.radius() + 4) return null;

        // 離最近那個筒的圓心多遠
        int i = Math.round((along - offset(b)) / (float) pitch);
        i = Math.clamp(i, 0, b.count() - 1);
        int cu = offset(b) + i * pitch;
        double d = Math.sqrt((double) (along - cu) * (along - cu) + (double) across * across);

        if (h <= 2) {
            // 底座：把整組筒的腳連成一塊，筒才不像幾根插在地上的管子
            if (d <= b.radius() + 2) return plot.skin(wx, wy, wz);
        }
        if (h <= b.height()) {
            if (d > b.radius()) return null;
            // 殼。筒身是空的，只有頂上那一片是實的
            if (h == b.height() || d > b.radius() - 1.5) return plot.skin(wx, wy, wz);
            return null;
        }

        int up = h - b.height();
        return b.big() ? gallery(b, along - cu, across, up, d, plot, wx, wy, wz)
                : house(b, along, across, up, plot, wx, wy, wz);
    }

    /** 一排的第一個筒心在哪。 */
    private static int offset(Bank b) {
        return -(b.radius() * 2 + (b.big() ? 0 : GAP)) * (b.count() - 1) / 2;
    }

    /**
     * 一排筒頂上那條作業房：一個橫跨整排的方盒，一端立一座高出來的樓梯塔。
     *
     * <p>方盒**要蓋滿整排**。一個筒一個小房子的話，整排讀起來是一排獨立的塔；
     * 一條連通的房子才把它們綁成一件設備——那條房子就是輸送帶走的地方。
     */
    private BlockState house(Bank b, int along, int across, int up,
                             Plot plot, int wx, int wy, int wz) {
        int half = (b.radius() * 2 + GAP) * b.count() / 2;
        int end = offset(b) - b.radius() - 1;               // 樓梯塔在這一端
        boolean inStair = along >= end && along < end + 7
                && Math.abs(across) <= 3;

        int tall = b.capH() + (inStair ? b.stair() : 0);
        if (up > tall) return null;
        if (!inStair && (along < -half || along > half || Math.abs(across) > b.radius())) {
            return null;
        }

        boolean shell = up == tall || Math.abs(across) >= b.radius() - 1
                || along <= -half + 1 || along >= half - 1 || inStair;
        if (!shell) return null;

        // 開窗：橫向一排一排的長窗。上下留邊，不然盒子會被切成一條一條
        if (up >= 2 && up <= tall - 2 && Math.floorMod(up, 3) != 0
                && Math.floorMod(along, 4) != 0) {
            return null;
        }
        return plot.skin(wx, wy, wz);
    }

    /**
     * 巨筒頂上那一圈作業環：比筒身稍微外伸，一圈開滿窗。
     *
     * <p>外伸是關鍵。齊平的話它只是筒身的最後幾格，整支筒讀成一根等粗的柱子；
     * 挑出去一點才有一個**頭**，那一圈陰影就是這種筒唯一的表情。
     */
    private BlockState gallery(Bank b, int along, int across, int up, double d,
                               Plot plot, int wx, int wy, int wz) {
        int out = b.radius() + 2;
        if (up > b.capH()) return null;
        if (d > out) return null;
        if (up == 0 || up == b.capH()) return plot.skin(wx, wy, wz);   // 樓板與頂
        if (d <= out - 2) return null;                                  // 環裡面是空的

        // 立柱之間開窗。柱子用角度分，所以繞一圈的間距是均勻的
        double a = Math.atan2(across, along);
        int posts = Math.max(10, out * 2 / 3);
        double f = (a + Math.PI) / (Math.PI * 2) * posts;
        boolean post = f - Math.floor(f) < 0.42;
        if (!post && up <= b.capH() - 2) return null;
        return plot.skin(wx, wy, wz);
    }
}
