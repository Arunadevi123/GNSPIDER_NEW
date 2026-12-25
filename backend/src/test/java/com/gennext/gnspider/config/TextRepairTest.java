package com.gennext.gnspider.config;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class TextRepairTest {
    @Test
    void repairsBrokenSpacesAndQuotes() {
        assertEquals("Hariharan T G", TextRepair.repair("Hariharan T\u00C2\u00A0G"));
        assertEquals("Hariharan T G", TextRepair.repair("Hariharan T\u00C2 G"));
        assertEquals("Hariharan T G", TextRepair.repair("Hariharan T\u00A0G"));
        assertEquals("It\u2019s done", TextRepair.repair("It\u00E2\u20AC\u2122s done"));
    }

    @Test
    void blanksPlaceholderWordsAndLeavesNormalTextAlone() {
        assertEquals("", TextRepair.repair("undefined"));
        assertEquals("", TextRepair.repair(" null "));
        assertEquals("Navin RL", TextRepair.repair("Navin RL"));
        assertEquals("José", TextRepair.repair("José"));
        assertEquals("line1\n  line2", TextRepair.repair("line1\n  line2"));
    }
}
