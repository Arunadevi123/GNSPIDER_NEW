package com.gennext.gnspider.employee;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.server.ResponseStatusException;

class ProjectManagersTest {
    @Test
    void splitsTrimsAndDeduplicatesManagers() {
        assertEquals(List.of("Asha K", "Ravi M"), ProjectAccessController.managerNames(" Asha K,Ravi M , asha k,, "));
        assertEquals(List.of("Asha K"), ProjectAccessController.managerNames("Asha K"));
        assertEquals(List.of(), ProjectAccessController.managerNames(" , "));
    }

    @Test
    void anyAssignedManagerCanSaveThePlanButOthersCannot() {
        assertDoesNotThrow(() -> savePlanAs("Asha K"));
        assertDoesNotThrow(() -> savePlanAs("ravi m"));
        ResponseStatusException denied = assertThrows(ResponseStatusException.class, () -> savePlanAs("Ravi"));
        assertEquals(HttpStatus.FORBIDDEN, denied.getStatusCode());
    }

    @SuppressWarnings("unchecked")
    private void savePlanAs(String name) {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        Map<String, Object> project = new HashMap<>(Map.of("id", 1, "projectId", "P1", "projectManager", "Asha K, Ravi M"));
        when(jdbc.queryForMap(anyString(), any(Object[].class))).thenReturn(project);
        when(jdbc.query(anyString(), any(ResultSetExtractor.class), any(Object[].class))).thenReturn(name);
        when(jdbc.queryForList(contains("FIND_IN_SET"), any(Object[].class))).thenReturn(List.of(project));
        new ProjectAccessController(jdbc).saveExecutionPlan(1, Map.of("activities", List.of()),
                new UsernamePasswordAuthenticationToken("e1", "x", List.of(new SimpleGrantedAuthority("ROLE_PROJECT_MANAGER"))));
    }
}
