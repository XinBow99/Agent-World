package com.xinbow99.brutalist.worldgen;

import net.minecraft.util.RandomSource;

/**
 * 量體的室內：把深處挖空，每隔一段留一片樓板。
 *
 * <h2>唯一的不變式</h2>
 * <p><b>室內只能在「往六個方向各走 {@link #SHELL} 格都還是實心」的地方動手。</b>
 *
 * <p>這一條同時解掉兩件事。其一，外殼厚度有了下限，所以立面開窗與風化那兩個
 * 「離表面多近」的判斷（{@link Plot#carved}、{@link Plot#bitten}）永遠問不到室內——
 * 外部長什麼樣，跟這裡挖不挖，是無關的兩件事。其二，這個判斷對**每一種形狀**都成立：
 * 圓筒的內壁、梯形的退縮、集合體那一團互相插接的盒子，全部只要問 {@link Plot#deepEnough}，
 * 室內完全不必知道有 {@link Form} 這個東西。逐形狀寫室內就是八份會各自走味的程式碼。
 *
 * <h2>它不能回饋給 solid()</h2>
 * <p>挖空**不是**量體的一部分：{@link Plot#solid} 永遠回報結構上的實體。基座往哪裡補、
 * 屋頂設備長在哪、天橋接在哪一面牆，那些消費者問的都是它。挖空一旦寫進 solid()，
 * 那些東西會同時改變，而且每一個都要重新調。所以室內排在最後一層，只有「把已經決定要放的
 * 方塊改成空氣」這一個權力。
 *
 * <h2>一層跨好幾條窗帶</h2>
 * <p>樓板的間距是**窗帶間距的整數倍**，而且切齊到窗帶的正上方（{@code offset}）。
 * 兩個效果：窗戶不會被樓板從中間切開；而窗帶落在天花板下面，變成高側窗——
 * 這種尺度的空間本來就該從上面採光，窗開在腳邊只會讓人看到樓板的斷面。
 *
 * <p>間距取兩到四條窗帶，也就是淨高八到三十格。低的那種是一般的樓層，高的那種一層要走
 * 十幾秒才到對面——後者是這個世界該有的東西，前者只是為了不要每一棟都一樣。
 */
public record Interior(int storey, int thickness, int offset, int wellR) {

    /**
     * 外殼有多厚。
     *
     * <p>這個數字同時是**窗挖多深**（見 {@link Plot#carved}）——它們必須是同一個常數，
     * 不然窗開了也看不到外面：窗淺於外殼的話，窗底跟室內之間永遠夾著幾格實心，
     * 那個窗從外面看是個凹槽，從裡面看是一面牆。讓兩者共用一個常數，窗就是**打穿的**，
     * 不必去對齊兩個各自調過的數字。
     *
     * <p>三格。再厚就要把窗挖得比外牆的凹陷還深，凹陷是立面唯一的表情；
     * 再薄則牆就不是牆了。
     */
    static final int SHELL = 3;

    /**
     * 擲一份，{@code null} ＝ 這棟樓維持實心。
     *
     * <p>**看不到裡面就不挖。** 不開窗的量體（{@link Plot#raw}）是一塊純粹的幾何體，
     * 挖了也沒有人看得到；穿孔牆本來就薄，六格的外殼判斷會自己把它擋掉。
     * 這不只是省事——那是這一層唯一花得起的效能：挖空要問六次量體，而集合體問一次是
     * 二十七個晶格。
     */
    public static Interior roll(RandomSource r, Form form, boolean raw,
                                int floorHeight, int plinth, int width, int depth) {
        if (raw || form == Form.PERFORATED) return null;
        int bands = 2 + r.nextInt(3);                 // 一層橫跨兩到四條窗帶
        // 只有圓筒開天井。直徑取短邊的三到四成半：小於這個就只是一根管道井，
        // 而天井要成立的條件是**站在底下抬頭看得到天空**——那需要它大到不像設備
        int wellR = form == Form.CYLINDER
                ? Math.min(width, depth) * (15 + r.nextInt(8)) / 100
                : 0;
        return new Interior(floorHeight * bands, 2 + r.nextInt(2), plinth + 2, wellR);
    }

    /**
     * 天井：從地面一路開到天空，把每一層樓板都切穿。
     *
     * <p>圓筒是唯一一種**平面本身就有中心**的形狀，所以只有它開得出天井：別的形狀的中心
     * 是外接矩形算出來的，不是量體自己的，井會開在一個沒有意義的地方。
     *
     * <p>只驗**水平**方向的外殼，不驗上下。天井本來就要穿破屋頂——往上問的話它會被自己的
     * 樓頂堵住，變成一個封在裡面的中空管子，那正好是這件事唯一不能接受的結果。
     * 橫向仍然留著外殼，所以從外面看這棟樓完全沒變，只有從上面才看得到那個洞。
     */
    public boolean well(int u, int v, int h, Plot p) {
        if (wellR <= 0) return false;
        double du = u - (p.width() - 1) / 2.0;
        double dv = v - (p.depth() - 1) / 2.0;
        if (du * du + dv * dv > (double) wellR * wellR) return false;
        // 高度夾在量體之內再問：屋頂之上 solid() 一律是假的，不夾的話井口自己會把自己封掉
        return p.deepEnoughFlat(u, v, Math.clamp(h, 0, p.height() - 1), SHELL);
    }

    /** 這一格要不要改成空氣。 */
    public boolean hollow(int u, int v, int h, Plot p) {
        // 天井排在樓板前面：它就是要把樓板切穿的，不然它不是天井，是一疊對齊的洞
        if (well(u, v, h, p)) return true;
        // 便宜的先判斷：樓板本身佔了十分之一左右，這些格子不必付下面那六次量體的錢
        if (plate(h)) return false;
        return p.deepEnough(u, v, h, SHELL);
    }

    /** 這個高度是不是樓板。 */
    private boolean plate(int h) {
        return Math.floorMod(h - offset, storey) < thickness;
    }
}
