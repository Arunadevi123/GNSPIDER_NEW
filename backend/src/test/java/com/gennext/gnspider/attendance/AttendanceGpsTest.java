package com.gennext.gnspider.attendance;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.junit.jupiter.api.Test;

class AttendanceGpsTest {
    @Test
    void keepsARealPosition() {
        assertEquals("12.971600,77.594600,18", AttendanceService.gps("12.9716,77.5946,18"));
        assertEquals("-33.868800,151.209300,5", AttendanceService.gps("-33.8688,151.2093,5.2"));
    }

    @Test
    void dropsAnythingElse() {
        assertNull(AttendanceService.gps(null));
        assertNull(AttendanceService.gps("Bangalore"));
        assertNull(AttendanceService.gps("91,77,10"));
        assertNull(AttendanceService.gps("12,181,10"));
        assertNull(AttendanceService.gps("NaN,NaN,NaN"));
        assertNull(AttendanceService.gps("12.9,77.5,10&x=1"));
    }
}
